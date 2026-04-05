from datetime import timedelta

from django.contrib.auth.models import User
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.accounts.models import UserNotification, UserProfile
from .models import BlindDateRoom, Match, Swipe, SwipeAction, UserReport
from .serializers import SwipeSerializer, UserReportSerializer
from .services import haversine_km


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
    result = []
    now = timezone.now()

    for item in candidates[:100]:
        distance = None
        if profile and all(v is not None for v in [profile.latitude, profile.longitude, item.latitude, item.longitude]):
            distance = haversine_km(profile.latitude, profile.longitude, item.latitude, item.longitude)
            if max_distance_km is not None and distance > max_distance_km:
                continue

        vibe_score = 0
        if profile:
            vibe_score = len(set(profile.vibe_music).intersection(item.vibe_music))
            vibe_score += len(set(profile.vibe_movies).intersection(item.vibe_movies))
            vibe_score += len(set(profile.vibe_code_style).intersection(item.vibe_code_style))

        is_recently_active = bool(item.last_active_at and (now - item.last_active_at) <= timedelta(seconds=35))
        computed_online = bool(item.is_online_now and is_recently_active and not item.is_ghost_mode)

        is_new_member = bool(item.created_at and (now - item.created_at) <= timedelta(days=4))

        result.append(
            {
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
                "avatar_url": item.avatar_url,
                "city": item.city,
                "distance_km": round(distance, 2) if distance is not None else None,
                "vibe_score": vibe_score,
                "vibes": {
                    "music": item.vibe_music,
                    "movies": item.vibe_movies,
                    "code_style": item.vibe_code_style,
                },
            }
        )

    result.sort(key=lambda x: x["vibe_score"], reverse=True)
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
                f"Uhha, Hard to hear {withdrawer_name} has broke the Hartsy relationship with you. "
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
