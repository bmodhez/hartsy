from datetime import timedelta

from django.contrib.auth.models import User
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.accounts.models import (
    BoostPaymentSubmission,
    ProfilePhotoSubmission,
    UserNotification,
    UserProfile,
    is_remote_media_value,
)
from .models import BlindDateRoom, Match, ProfileView, Swipe, SwipeAction, UserReport
from .serializers import SwipeSerializer, UserReportSerializer
from .services import haversine_km, resolve_coordinates


BOOST_PRIORITY_RANK = {
    "elite": 0,
    "power": 1,
    "popular": 2,
    "starter": 3,
}
FREE_PLAN_DAILY_LIKE_LIMIT = 4


def _resolve_active_boosts_for_users(user_ids, now):
    normalized_user_ids = [int(user_id) for user_id in user_ids if int(user_id) > 0]
    if not normalized_user_ids:
        return {}

    boost_qs = (
        BoostPaymentSubmission.objects.filter(
            user_id__in=normalized_user_ids,
            status="approved",
            activated_at__lte=now,
            expires_at__gt=now,
        )
        .order_by("user_id", "-activated_at", "-created_at")
    )

    boost_by_user_id = {}
    for item in boost_qs:
        if item.user_id not in boost_by_user_id:
            boost_by_user_id[item.user_id] = item

    return boost_by_user_id


def _apply_boost_slot_positioning(candidates):
    if len(candidates) <= 1:
        return candidates

    # Stable sort keeps existing vibe-score ordering inside each tier while applying boost priority.
    return sorted(
        candidates,
        key=lambda item: BOOST_PRIORITY_RANK.get(
            str(item.get("boost_plan") or "").strip().lower(),
            len(BOOST_PRIORITY_RANK) + 1,
        ),
    )


def _resolve_approved_photo_urls_for_users(user_ids, limit=2):
    normalized_user_ids = [int(user_id) for user_id in user_ids if int(user_id) > 0]
    if not normalized_user_ids:
        return {}

    submissions = (
        ProfilePhotoSubmission.objects.filter(
            user_id__in=normalized_user_ids,
            status="approved",
        )
        .exclude(photo="")
        .order_by("user_id", "-reviewed_at", "-created_at")
    )

    photo_map = {user_id: [] for user_id in normalized_user_ids}
    for item in submissions:
        current = photo_map.get(item.user_id)
        if current is None or len(current) >= limit:
            continue
        raw_name = str(getattr(item.photo, "name", "") or "").strip()
        if is_remote_media_value(raw_name):
            url = raw_name
        else:
            try:
                url = str(item.photo.url or "").strip()
            except Exception:
                url = ""
        if not url or url in current:
            continue
        current.append(url)

    return photo_map


def _build_profile_payload(item, viewer_profile, liked_ids, active_boost, approved_photo_map, now, distance=None):
    vibe_score = 0
    if viewer_profile:
        vibe_score = len(set(viewer_profile.vibe_music).intersection(item.vibe_music))
        vibe_score += len(set(viewer_profile.vibe_movies).intersection(item.vibe_movies))
        vibe_score += len(set(viewer_profile.vibe_code_style).intersection(item.vibe_code_style))

    is_recently_active = bool(item.last_active_at and (now - item.last_active_at) <= timedelta(seconds=35))
    computed_online = bool(item.is_online_now and is_recently_active and not item.is_ghost_mode)
    is_new_member = bool(item.created_at and (now - item.created_at) <= timedelta(days=4))

    photo_urls = list(approved_photo_map.get(item.user_id, []))
    avatar_url = str(item.avatar_url or "").strip()
    if avatar_url and avatar_url in photo_urls:
        photo_urls = [avatar_url, *[url for url in photo_urls if url != avatar_url]]

    return {
        "user_id": item.user_id,
        "username": item.user.username,
        "display_name": item.display_name,
        "is_admin": bool(item.user.is_staff or item.user.is_superuser),
        "is_premium_member": bool(item.is_premium_member or item.user.is_staff or item.user.is_superuser),
        "is_email_verified": bool(item.is_email_verified),
        "is_liked": item.user_id in liked_ids,
        "is_new_member": is_new_member,
        "profile_created_at": item.created_at,
        "gender": item.gender,
        "is_online": computed_online,
        "looking_for": item.looking_for,
        "date_of_birth": item.date_of_birth,
        "height": item.height,
        "weight": item.weight,
        "hair_color": item.hair_color,
        "smoke": item.smoke,
        "body_type": item.body_type,
        "drugs": item.drugs,
        "marital_status": item.marital_status,
        "drink": item.drink,
        "children": item.children,
        "relation_type": item.relation_type,
        "religion": item.religion,
        "ethnicity": item.ethnicity,
        "self_description": item.self_description,
        "interests": item.interests,
        "bio": item.bio,
        "avatar_url": avatar_url,
        "photo_urls": photo_urls,
        "city": item.city,
        "distance_km": round(distance, 2) if distance is not None else None,
        "vibe_score": vibe_score,
        "vibes": {
            "music": item.vibe_music,
            "movies": item.vibe_movies,
            "code_style": item.vibe_code_style,
        },
        "boost_plan": active_boost.plan_key if active_boost else None,
        "boost_expires_at": active_boost.expires_at.isoformat() if active_boost and active_boost.expires_at else None,
    }


@api_view(["GET"])
def candidates_view(request):
    me = request.user
    try:
        profile = me.profile
    except UserProfile.DoesNotExist:
        profile = None


    candidates = (
        UserProfile.objects.exclude(user=me)
        .filter(is_profile_setup_complete=True)
        .select_related("user")
        .order_by("-created_at")
    )

    liked_ids = set(
        Swipe.objects.filter(
            from_user=me,
            action=SwipeAction.RIGHT,
        ).values_list("to_user_id", flat=True)
    )

    max_distance_param = request.query_params.get("max_distance_km")
    max_distance_km = None
    if max_distance_param not in (None, ""):
        try:
            max_distance_km = float(max_distance_param)
        except (TypeError, ValueError):
            max_distance_km = None
    now = timezone.now()
    candidate_batch = list(candidates[:100])
    active_boost_map = _resolve_active_boosts_for_users([item.user_id for item in candidate_batch], now)
    approved_photo_map = _resolve_approved_photo_urls_for_users([item.user_id for item in candidate_batch], limit=2)

    viewer_coordinates = None
    if profile:
        viewer_coordinates = resolve_coordinates(profile.latitude, profile.longitude, profile.city)

    result = []

    for item in candidate_batch:
        active_boost = active_boost_map.get(item.user_id)
        distance = None
        if viewer_coordinates:
            candidate_coordinates = resolve_coordinates(item.latitude, item.longitude, item.city)
            if candidate_coordinates:
                distance = haversine_km(
                    viewer_coordinates[0],
                    viewer_coordinates[1],
                    candidate_coordinates[0],
                    candidate_coordinates[1],
                )
                if max_distance_km is not None and distance > max_distance_km:
                    continue

        result.append(
            _build_profile_payload(
                item,
                profile,
                liked_ids,
                active_boost,
                approved_photo_map,
                now,
                distance,
            )
        )

    result.sort(key=lambda x: x["vibe_score"], reverse=True)
    result = _apply_boost_slot_positioning(result)
    return Response(result)


@api_view(["GET", "POST"])
def profile_views_view(request):
    if request.method == "POST":
        viewed_user_id = int(request.data.get("viewed_user_id") or 0)
        if not viewed_user_id:
            return Response({"detail": "viewed_user_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        if viewed_user_id == request.user.id:
            return Response({"status": "ignored"}, status=status.HTTP_200_OK)

        try:
            viewed_user = User.objects.get(id=viewed_user_id)
        except User.DoesNotExist:
            return Response({"detail": "Target user not found"}, status=status.HTTP_404_NOT_FOUND)

        try:
            viewer_profile = request.user.profile
        except UserProfile.DoesNotExist:
            viewer_profile = None

        if viewer_profile and viewer_profile.is_ghost_mode:
            return Response({"status": "ignored"}, status=status.HTTP_200_OK)

        ProfileView.objects.update_or_create(
            viewer=request.user,
            viewed_user=viewed_user,
            defaults={"viewed_at": timezone.now()},
        )
        return Response({"status": "recorded"}, status=status.HTTP_201_CREATED)

    now = timezone.now()
    view_qs = (
        ProfileView.objects.filter(viewed_user=request.user)
        .select_related("viewer")
        .order_by("-viewed_at")[:120]
    )

    viewer_ids = [item.viewer_id for item in view_qs]
    if not viewer_ids:
        return Response([])

    viewer_profiles = (
        UserProfile.objects.filter(user_id__in=viewer_ids)
        .select_related("user")
    )
    profile_map = {profile.user_id: profile for profile in viewer_profiles}

    try:
        current_profile = request.user.profile
    except UserProfile.DoesNotExist:
        current_profile = None

    viewer_coordinates = None
    if current_profile:
        viewer_coordinates = resolve_coordinates(current_profile.latitude, current_profile.longitude, current_profile.city)

    liked_ids = set(
        Swipe.objects.filter(
            from_user=request.user,
            action=SwipeAction.RIGHT,
        ).values_list("to_user_id", flat=True)
    )

    active_boost_map = _resolve_active_boosts_for_users(viewer_ids, now)
    approved_photo_map = _resolve_approved_photo_urls_for_users(viewer_ids, limit=2)

    result = []
    for view_item in view_qs:
        item = profile_map.get(view_item.viewer_id)
        if not item:
            continue

        distance = None
        if viewer_coordinates:
            candidate_coordinates = resolve_coordinates(item.latitude, item.longitude, item.city)
            if candidate_coordinates:
                distance = haversine_km(
                    viewer_coordinates[0],
                    viewer_coordinates[1],
                    candidate_coordinates[0],
                    candidate_coordinates[1],
                )

        active_boost = active_boost_map.get(item.user_id)
        payload = _build_profile_payload(
            item,
            current_profile,
            liked_ids,
            active_boost,
            approved_photo_map,
            now,
            distance,
        )
        payload["viewed_at"] = view_item.viewed_at.isoformat() if view_item.viewed_at else None
        result.append(payload)

    return Response(result)


@api_view(["POST"])
def swipe_view(request):
    serializer = SwipeSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    to_user_id = serializer.validated_data["to_user_id"]
    action = serializer.validated_data["action"]
    pass_hours = serializer.validated_data["pass_hours"]

    if request.user.id == to_user_id:
        return Response({"detail": "Cannot swipe yourself"}, status=status.HTTP_400_BAD_REQUEST)

    try:
        to_user = User.objects.get(id=to_user_id)
    except User.DoesNotExist:
        return Response({"detail": "Target user not found"}, status=status.HTTP_404_NOT_FOUND)

    existing_swipe = Swipe.objects.filter(from_user=request.user, to_user=to_user).only("action").first()
    try:
        current_user_profile = request.user.profile
    except UserProfile.DoesNotExist:
        current_user_profile = None

    is_premium_member = bool(current_user_profile and current_user_profile.is_premium_member)
    is_new_like_action = action == SwipeAction.RIGHT and (
        existing_swipe is None or existing_swipe.action != SwipeAction.RIGHT
    )

    if is_new_like_action and not is_premium_member:
        likes_sent_today = Swipe.objects.filter(
            from_user=request.user,
            action=SwipeAction.RIGHT,
            created_at__date=timezone.localdate(),
        ).count()

        if likes_sent_today >= FREE_PLAN_DAILY_LIKE_LIMIT:
            return Response(
                {
                    "detail": "You've reached your daily like limit.",
                    "code": "daily_like_limit_reached",
                    "daily_like_limit": FREE_PLAN_DAILY_LIKE_LIMIT,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

    should_notify_like = action == SwipeAction.RIGHT and (
        existing_swipe is None or existing_swipe.action != SwipeAction.RIGHT
    )
    user_one_id, user_two_id = sorted([request.user.id, to_user.id])
    existing_match = Match.objects.filter(user_one_id=user_one_id, user_two_id=user_two_id).first()
    should_notify_match_withdraw = action == SwipeAction.LEFT and existing_match is not None
    should_withdraw_without_hide = action == SwipeAction.LEFT and pass_hours == 0

    liker_display_name = ""
    try:
        liker_display_name = str(request.user.profile.display_name or "").strip()
    except UserProfile.DoesNotExist:
        liker_display_name = ""
    liker_name = liker_display_name or request.user.username

    swipe_id = None
    if should_withdraw_without_hide:
        Swipe.objects.filter(from_user=request.user, to_user=to_user).delete()
    else:
        hide_until = timezone.now() + timedelta(hours=pass_hours) if action == SwipeAction.LEFT else None
        swipe, _ = Swipe.objects.update_or_create(
            from_user=request.user,
            to_user=to_user,
            defaults={"action": action, "hide_until": hide_until},
        )
        swipe_id = swipe.id

    if should_notify_like:
        UserNotification.objects.create(
            user=to_user,
            level="info",
            message=f"{liker_name} liked your profile.",
        )

    if should_notify_match_withdraw:
        if should_withdraw_without_hide:
            # A hard break should clear the reciprocal like as well,
            # otherwise the ex-match appears again in incoming requests.
            Swipe.objects.filter(
                from_user=to_user,
                to_user=request.user,
                action=SwipeAction.RIGHT,
            ).delete()

        withdrawer_display_name = ""
        try:
            withdrawer_display_name = str(request.user.profile.display_name or "").strip()
        except UserProfile.DoesNotExist:
            withdrawer_display_name = ""

        withdrawer_name = withdrawer_display_name or request.user.username
        existing_match.delete()
        UserNotification.objects.create(
            user=to_user,
            level="error",
            message=(
                f"Uh-Oh, Hard to hear {withdrawer_name} has broke the Hartsy relationship with you. "
                "\U0001F614"
            ),
        )

    reverse_like = Swipe.objects.filter(
        from_user=to_user,
        to_user=request.user,
        action=SwipeAction.RIGHT,
    ).exists()

    if action == SwipeAction.RIGHT and reverse_like:
        match, created = Match.objects.get_or_create(user_one_id=user_one_id, user_two_id=user_two_id)
        BlindDateRoom.objects.get_or_create(match=match)
        if created:
            UserNotification.objects.create(
                user=to_user,
                level="success",
                message=(
                    f"Congratulations! {liker_name} has liked back your profile.. "
                    f"You are currently matched {liker_name} ❤️"
                ),
            )
        return Response(
            {
                "status": "Its a Match!",
                "is_match": True,
                "match_id": match.id,
                "swipe_id": swipe_id,
            },
            status=status.HTTP_201_CREATED,
        )

    if should_withdraw_without_hide:
        return Response(
            {
                "status": "Swipe withdrawn",
                "is_match": False,
                "match_id": None,
                "swipe_id": None,
            },
            status=status.HTTP_200_OK,
        )

    return Response(
        {
            "status": "Swipe saved",
            "is_match": False,
            "match_id": None,
            "swipe_id": swipe_id,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
def report_user_view(request):
    serializer = UserReportSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    to_user_id = serializer.validated_data["to_user_id"]
    reason = serializer.validated_data["reason"]
    other_text = serializer.validated_data.get("other_text", "")

    if request.user.id == to_user_id:
        return Response({"detail": "You cannot report yourself."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        to_user = User.objects.get(id=to_user_id)
    except User.DoesNotExist:
        return Response({"detail": "Target user not found"}, status=status.HTTP_404_NOT_FOUND)

    now = timezone.now()
    latest_report = (
        UserReport.objects.filter(reporter=request.user, reported_user=to_user)
        .order_by("-created_at")
        .first()
    )

    cooldown_duration = timedelta(minutes=10)
    if latest_report and (now - latest_report.created_at) < cooldown_duration:
        retry_after_seconds = max(
            int((latest_report.created_at + cooldown_duration - now).total_seconds()),
            1,
        )
        return Response(
            {
                "detail": "You can report this user again after 10 minutes.",
                "retry_after_seconds": retry_after_seconds,
            },
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    report = UserReport.objects.create(
        reporter=request.user,
        reported_user=to_user,
        reason=reason,
        other_text=other_text,
    )

    return Response(
        {
            "status": "Report submitted",
            "report_id": report.id,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
def admin_reports_dashboard_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    limit_param = request.query_params.get("limit", "80")
    try:
        limit = int(limit_param)
    except (TypeError, ValueError):
        limit = 80
    limit = max(10, min(limit, 200))

    now = timezone.now()
    reports_queryset = UserReport.objects.select_related("reporter", "reported_user").order_by("-created_at")
    recent_reports = list(reports_queryset[:limit])

    reports_payload = [
        {
            "id": item.id,
            "reporter_id": item.reporter_id,
            "reporter_username": item.reporter.username,
            "reported_user_id": item.reported_user_id,
            "reported_username": item.reported_user.username,
            "reason": item.reason,
            "reason_label": item.get_reason_display(),
            "other_text": item.other_text,
            "created_at": item.created_at,
        }
        for item in recent_reports
    ]

    by_reason = []
    for reason_code, reason_label in UserReport._meta.get_field("reason").choices:
        reason_count = reports_queryset.filter(reason=reason_code).count()
        by_reason.append(
            {
                "reason": reason_code,
                "label": reason_label,
                "count": reason_count,
            }
        )

    summary = {
        "total_users": User.objects.count(),
        "total_reports": reports_queryset.count(),
        "reports_last_24h": reports_queryset.filter(created_at__gte=now - timedelta(hours=24)).count(),
        "unique_reporters": reports_queryset.values("reporter_id").distinct().count(),
        "unique_reported_users": reports_queryset.values("reported_user_id").distinct().count(),
    }

    return Response(
        {
            "summary": summary,
            "by_reason": by_reason,
            "reports": reports_payload,
        }
    )


@api_view(["POST"])
def admin_report_reply_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    report_id_raw = request.data.get("report_id")
    reply_message = str(request.data.get("message") or "").strip()

    try:
        report_id = int(report_id_raw)
    except (TypeError, ValueError):
        return Response({"detail": "Invalid report id."}, status=status.HTTP_400_BAD_REQUEST)

    if not reply_message:
        return Response({"detail": "Reply message is required."}, status=status.HTTP_400_BAD_REQUEST)

    if len(reply_message) > 500:
        return Response({"detail": "Reply message is too long (max 500 chars)."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        report_item = UserReport.objects.select_related("reporter").get(id=report_id)
    except UserReport.DoesNotExist:
        return Response({"detail": "Report not found."}, status=status.HTTP_404_NOT_FOUND)

    UserNotification.objects.create(
        user=report_item.reporter,
        level="info",
        message=f"Team Hartsy: {reply_message}",
    )

    return Response(
        {
            "status": "sent",
            "report_id": report_item.id,
            "reporter_username": report_item.reporter.username,
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
def my_matches_view(request):
    matches = Match.objects.filter(Q(user_one=request.user) | Q(user_two=request.user)).order_by("-matched_at")
    payload = []

    for match in matches:
        other = match.user_two if match.user_one_id == request.user.id else match.user_one
        room = getattr(match, "blind_room", None)
        payload.append(
            {
                "match_id": match.id,
                "matched_at": match.matched_at,
                "other_user_id": other.id,
                "other_username": other.username,
                "is_revealed": room.is_revealed if room else False,
                "reveal_at": room.reveal_at if room else None,
            }
        )

    return Response(payload)


@api_view(["GET"])
def incoming_requests_view(request):
    me = request.user
    now = timezone.now()

    incoming_swipes = (
        Swipe.objects.filter(to_user=me, action=SwipeAction.RIGHT)
        .select_related("from_user", "from_user__profile")
        .order_by("-created_at")
    )

    my_liked_ids = set(
        Swipe.objects.filter(from_user=me, action=SwipeAction.RIGHT).values_list("to_user_id", flat=True)
    )

    my_match_ids = set()
    for user_one_id, user_two_id in Match.objects.filter(
        Q(user_one=me) | Q(user_two=me)
    ).values_list("user_one_id", "user_two_id"):
        my_match_ids.add(user_two_id if user_one_id == me.id else user_one_id)

    payload = []
    for swipe in incoming_swipes:
        sender = swipe.from_user
        sender_id = sender.id

        if sender_id in my_liked_ids or sender_id in my_match_ids:
            continue

        sender_profile = getattr(sender, "profile", None)
        if not sender_profile or not sender_profile.is_profile_setup_complete:
            continue

        is_recently_active = bool(
            sender_profile.last_active_at and (now - sender_profile.last_active_at) <= timedelta(seconds=35)
        )
        computed_online = bool(
            sender_profile.is_online_now and is_recently_active and not sender_profile.is_ghost_mode
        )

        sender_display_name = str(sender_profile.display_name or "").strip() or sender.username
        payload.append(
            {
                "user_id": sender_id,
                "username": sender.username,
                "display_name": sender_display_name,
                "avatar_url": sender_profile.avatar_url,
                "city": sender_profile.city,
                "is_online": computed_online,
                "is_admin": bool(sender.is_staff or sender.is_superuser),
                "message": f"{sender_display_name} liked your profile.",
                "created_at": swipe.created_at,
            }
        )

    return Response({"requests": payload})


@api_view(["GET"])
def blind_reveal_view(request, match_id: int):
    match = Match.objects.filter(id=match_id).first()
    if not match:
        return Response({"detail": "Match not found"}, status=status.HTTP_404_NOT_FOUND)

    if request.user.id not in [match.user_one_id, match.user_two_id]:
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    room = getattr(match, "blind_room", None)
    if not room:
        return Response({"detail": "No blind room"}, status=status.HTTP_404_NOT_FOUND)

    return Response({"is_revealed": room.is_revealed, "reveal_at": room.reveal_at})
