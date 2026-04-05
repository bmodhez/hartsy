from datetime import timedelta
import random

from django.conf import settings
from django.contrib.auth import authenticate, login
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db import IntegrityError
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from rest_framework import permissions, serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from .models import OTPCode, PremiumPaymentSubmission, ProfilePhotoSubmission, UserNotification
from .serializers import (
    ContactSupportSerializer,
    OTPRequestSerializer,
    OTPVerifySerializer,
    PasswordForgotSerializer,
    PremiumPaymentSubmissionCreateSerializer,
    PremiumPaymentSubmissionSerializer,
    ProfilePhotoSubmissionSerializer,
    ProfilePhotoUploadSerializer,
    ProfileSetupSerializer,
    RegisterSerializer,
    UserProfileSerializer,
    validate_username_rules,
)


def _sync_user_premium_membership(user) -> bool:
    profile = getattr(user, "profile", None)
    if not profile:
        return False

    now = timezone.now()
    has_active_subscription = PremiumPaymentSubmission.objects.filter(
        user=user,
        status="approved",
        expires_at__gt=now,
    ).exists()

    if profile.is_premium_member != has_active_subscription:
        profile.is_premium_member = has_active_subscription
        profile.save(update_fields=["is_premium_member"])

    return has_active_subscription


def _has_minimum_profile_fields(profile) -> bool:
    interests = profile.interests if isinstance(profile.interests, list) else []
    return all(
        [
            bool(str(profile.gender or "").strip()),
            bool(str(profile.looking_for or "").strip()),
            bool(profile.date_of_birth),
            bool(str(profile.city or "").strip()),
            len(interests) > 0,
        ]
    )


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def register_view(request):
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    return Response({"id": user.id, "username": user.username}, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
@ensure_csrf_cookie
def csrf_cookie_view(request):
    return Response({"detail": "CSRF cookie set."})


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def login_view(request):
    username = str(request.data.get("username", "")).strip().lower()
    password = request.data.get("password")
    user = authenticate(request, username=username, password=password)
    if not user:
        return Response({"detail": "Invalid credentials"}, status=status.HTTP_401_UNAUTHORIZED)
    login(request, user)
    profile = getattr(user, "profile", None)
    if profile:
        profile.is_online_now = True
        profile.last_active_at = timezone.now()
        profile.save(update_fields=["is_online_now", "last_active_at"])
    return Response({"detail": "Login successful"})


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def username_check_view(request):
    username = str(request.query_params.get("username", "")).strip().lower()

    if not username:
        return Response({"detail": "Username is required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        normalized_username = validate_username_rules(username)
    except serializers.ValidationError as exc:
        detail = exc.detail
        if isinstance(detail, list) and detail:
            detail = str(detail[0])
        return Response({"detail": str(detail)}, status=status.HTTP_400_BAD_REQUEST)

    exists = User.objects.filter(username__iexact=normalized_username).exists()
    if exists:
        return Response(
            {
                "available": False,
                "username": normalized_username,
                "detail": "Username already taken.",
            }
        )

    return Response(
        {
            "available": True,
            "username": normalized_username,
            "detail": "Username is available.",
        }
    )


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def forgot_password_view(request):
    serializer = PasswordForgotSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    email = serializer.validated_data["email"].strip().lower()
    user = User.objects.filter(email__iexact=email).first()

    if not user:
        return Response(
            {"detail": "No account found with this email."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    otp_code = f"{random.randint(0, 999999):06d}"
    OTPCode.objects.create(
        user=user,
        channel="email",
        destination=email,
        code=otp_code,
        expires_at=timezone.now() + timedelta(minutes=10),
    )

    subject = "Hartsy Password Reset"
    message = (
        f"Hi {user.username},\n\n"
        f"Your Hartsy password reset code is: {otp_code}\n"
        "This code is valid for 10 minutes.\n\n"
        "If you did not request this, please ignore this email."
    )

    send_mail(
        subject=subject,
        message=message,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[email],
        fail_silently=True,
    )

    return Response({
        "detail": "Password reset instructions have been sent to your email.",
    })


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def contact_support_view(request):
    serializer = ContactSupportSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    title = serializer.validated_data["title"]
    description = serializer.validated_data["description"]

    user_email = ""
    user_name = "Guest"
    if request.user and request.user.is_authenticated:
        user_email = (request.user.email or "").strip()
        user_name = request.user.username

    recipient_email = settings.CONTACT_FORM_RECIPIENT_EMAIL
    if not recipient_email:
        return Response(
            {"detail": "Contact form recipient email is not configured."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    subject = f"Hartsy Contact Form: {title}"
    message = (
        f"Sender: {user_name}\n"
        f"Sender Email: {user_email or 'Not provided'}\n\n"
        f"Title: {title}\n\n"
        f"Description:\n{description}"
    )

    sent = send_mail(
        subject=subject,
        message=message,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[recipient_email],
        fail_silently=True,
    )

    if not sent:
        return Response(
            {"detail": "Unable to send your message right now. Please try again."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response({"detail": "Your message has been sent successfully."})


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def profile_setup_view(request):
    serializer = ProfileSetupSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    username = serializer.validated_data["username"]
    password = serializer.validated_data["password"]
    user = authenticate(request, username=username, password=password)

    if not user:
        return Response({"detail": "Invalid account credentials."}, status=status.HTTP_401_UNAUTHORIZED)

    profile = user.profile
    profile.gender = serializer.validated_data["gender"]
    profile.looking_for = serializer.validated_data["looking_for"]
    profile.date_of_birth = serializer.validated_data["date_of_birth"]
    profile.city = serializer.validated_data.get("city", "")
    profile.latitude = serializer.validated_data.get("latitude")
    profile.longitude = serializer.validated_data.get("longitude")
    profile.interests = serializer.validated_data["interests"]
    profile.height = serializer.validated_data.get("height", "")
    profile.hair_color = serializer.validated_data.get("hair_color", "")
    profile.weight = serializer.validated_data.get("weight", "")
    profile.smoke = serializer.validated_data.get("smoke", "")
    profile.body_type = serializer.validated_data.get("body_type", "")
    profile.drugs = serializer.validated_data.get("drugs", "")
    profile.marital_status = serializer.validated_data.get("marital_status", "")
    profile.drink = serializer.validated_data.get("drink", "")
    profile.children = serializer.validated_data.get("children", "")
    profile.relation_type = serializer.validated_data.get("relation_type", "")
    profile.religion = serializer.validated_data.get("religion", "")
    profile.ethnicity = serializer.validated_data.get("ethnicity", "")
    profile.self_description = serializer.validated_data.get("self_description", "")
    profile.bio = serializer.validated_data.get("self_description", "")
    profile.vibe_music = [item for item in profile.interests if item == "music"]
    profile.vibe_movies = [item for item in profile.interests if item == "movies"]
    profile.vibe_code_style = [item for item in profile.interests if item == "coding"]
    profile.is_profile_setup_complete = True
    profile.save(
        update_fields=[
            "gender",
            "looking_for",
            "date_of_birth",
            "city",
            "latitude",
            "longitude",
            "interests",
            "height",
            "hair_color",
            "weight",
            "smoke",
            "body_type",
            "drugs",
            "marital_status",
            "drink",
            "children",
            "relation_type",
            "religion",
            "ethnicity",
            "self_description",
            "bio",
            "vibe_music",
            "vibe_movies",
            "vibe_code_style",
            "is_profile_setup_complete",
        ]
    )

    return Response({"detail": "Profile setup completed."})


@api_view(["POST"])
def request_otp_view(request):
    serializer = OTPRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    channel = serializer.validated_data["channel"]
    destination = str(serializer.validated_data["destination"]).strip()

    if channel == "email":
        destination = destination.lower()
        try:
            validate_email(destination)
        except ValidationError:
            return Response({"detail": "Enter a valid email address."}, status=status.HTTP_400_BAD_REQUEST)

        if User.objects.filter(email__iexact=destination).exclude(pk=request.user.pk).exists():
            return Response({"detail": "This email is already used by another account."}, status=status.HTTP_400_BAD_REQUEST)

    code = f"{random.randint(0, 999999):06d}"
    otp = OTPCode.objects.create(
        user=request.user,
        channel=channel,
        destination=destination,
        code=code,
        expires_at=timezone.now() + timedelta(minutes=5),
    )

    if channel == "email":
        sent = send_mail(
            subject="Hartsy Email Verification OTP",
            message=(
                f"Hi {request.user.username},\n\n"
                f"Your Hartsy verification OTP is: {code}\n"
                "This OTP is valid for 5 minutes.\n\n"
                "If you did not request this, you can ignore this email."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[destination],
            fail_silently=True,
        )

        if not sent:
            return Response({"detail": "Unable to send OTP email right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response({"detail": f"OTP sent to {destination}."})

    return Response({
        "detail": "OTP generated. Hook this to your SMS/Email provider.",
        "otp_debug": otp.code,
    })


@api_view(["POST"])
def verify_otp_view(request):
    serializer = OTPVerifySerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    channel = serializer.validated_data["channel"]
    destination = str(serializer.validated_data["destination"]).strip()
    if channel == "email":
        destination = destination.lower()

    otp = (
        OTPCode.objects.filter(
            user=request.user,
            channel=channel,
            destination=destination,
            code=serializer.validated_data["code"],
            is_used=False,
        )
        .order_by("-created_at")
        .first()
    )

    if not otp or otp.is_expired:
        return Response({"detail": "Invalid/expired OTP"}, status=status.HTTP_400_BAD_REQUEST)

    otp.is_used = True
    otp.save(update_fields=["is_used"])

    if channel == "email":
        if User.objects.filter(email__iexact=destination).exclude(pk=request.user.pk).exists():
            return Response({"detail": "This email is already used by another account."}, status=status.HTTP_400_BAD_REQUEST)

        request.user.email = destination
        request.user.save(update_fields=["email"])
        request.user.profile.is_email_verified = True
        request.user.profile.save(update_fields=["is_email_verified"])
        return Response({"detail": "OTP verified. Email updated successfully.", "email": destination})

    return Response({"detail": "OTP verified"})


@api_view(["GET", "PATCH"])
def me_profile_view(request):
    profile = request.user.profile
    has_admin_rights = bool(request.user.is_staff or request.user.is_superuser)
    has_active_premium = _sync_user_premium_membership(request.user)
    has_unlimited_access = bool(has_active_premium or has_admin_rights)

    if request.method == "GET":
        data = UserProfileSerializer(profile).data
        data["username"] = request.user.username
        data["email"] = request.user.email
        data["is_admin"] = has_admin_rights
        data["is_premium_member"] = has_unlimited_access
        data["username_change_count"] = profile.username_change_count
        if profile.username_last_changed_at:
            data["username_next_change_at"] = (
                profile.username_last_changed_at + timedelta(days=14)
            ).isoformat()
        else:
            data["username_next_change_at"] = None
        return Response(data)

    payload = request.data.copy()
    username_input = payload.pop("username", None)
    if isinstance(username_input, list):
        username_input = username_input[0] if username_input else None

    serializer = UserProfileSerializer(profile, data=payload, partial=True)
    serializer.is_valid(raise_exception=True)

    if username_input is not None:
        candidate_raw = str(username_input).strip().lower()
        if candidate_raw:
            normalized_username = validate_username_rules(candidate_raw)
            if normalized_username != request.user.username:
                if profile.username_change_count >= 1 and profile.username_last_changed_at:
                    next_change_at = profile.username_last_changed_at + timedelta(days=14)
                    if timezone.now() < next_change_at:
                        return Response(
                            {
                                "detail": (
                                    "Username can be changed once for free. "
                                    "Next change is available after 2 weeks."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                if User.objects.filter(username__iexact=normalized_username).exclude(pk=request.user.pk).exists():
                    return Response(
                        {"detail": "Username already taken."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                request.user.username = normalized_username
                request.user.save(update_fields=["username"])
                profile.username_change_count += 1
                profile.username_last_changed_at = timezone.now()
                profile.save(update_fields=["username_change_count", "username_last_changed_at"])

    serializer.save()

    # Keep vibe arrays and visibility-complete flag in sync even when user edits profile from Info page.
    interests = profile.interests if isinstance(profile.interests, list) else []
    next_vibe_music = [item for item in interests if item == "music"]
    next_vibe_movies = [item for item in interests if item == "movies"]
    next_vibe_code_style = [item for item in interests if item == "coding"]

    fields_to_update = []
    if profile.vibe_music != next_vibe_music:
        profile.vibe_music = next_vibe_music
        fields_to_update.append("vibe_music")
    if profile.vibe_movies != next_vibe_movies:
        profile.vibe_movies = next_vibe_movies
        fields_to_update.append("vibe_movies")
    if profile.vibe_code_style != next_vibe_code_style:
        profile.vibe_code_style = next_vibe_code_style
        fields_to_update.append("vibe_code_style")

    if not profile.is_profile_setup_complete and _has_minimum_profile_fields(profile):
        profile.is_profile_setup_complete = True
        fields_to_update.append("is_profile_setup_complete")

    if fields_to_update:
        profile.save(update_fields=fields_to_update)

    response_data = UserProfileSerializer(profile).data
    response_data["username"] = request.user.username
    response_data["email"] = request.user.email
    response_data["is_admin"] = has_admin_rights
    response_data["is_premium_member"] = has_unlimited_access
    response_data["username_change_count"] = profile.username_change_count
    if profile.username_last_changed_at:
        response_data["username_next_change_at"] = (
            profile.username_last_changed_at + timedelta(days=14)
        ).isoformat()
    else:
        response_data["username_next_change_at"] = None
    return Response(response_data)


@api_view(["POST"])
def me_presence_view(request):
    profile = request.user.profile
    is_online = bool(request.data.get("is_online", True))

    profile.is_online_now = is_online
    if is_online:
        profile.last_active_at = timezone.now()
        profile.save(update_fields=["is_online_now", "last_active_at"])
    else:
        profile.save(update_fields=["is_online_now"])

    return Response({"is_online": profile.is_online_now})


@api_view(["GET", "POST"])
def profile_photo_upload_view(request):
    if request.method == "GET":
        latest_submission = request.user.photo_submissions.order_by("-created_at").first()
        if not latest_submission:
            return Response({"submission": None})

        return Response({"submission": ProfilePhotoSubmissionSerializer(latest_submission).data})

    serializer = ProfilePhotoUploadSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    existing_submissions = request.user.photo_submissions.all()
    for existing in existing_submissions:
        if existing.photo:
            existing.photo.delete(save=False)
    existing_submissions.delete()

    submission = ProfilePhotoSubmission.objects.create(
        user=request.user,
        photo=serializer.validated_data["photo"],
        status="pending",
    )

    return Response(
        {
            "detail": "Photo queued for admin review.",
            "submission": ProfilePhotoSubmissionSerializer(submission).data,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
def notification_poll_view(request):
    notification = (
        UserNotification.objects.filter(user=request.user, is_read=False)
        .order_by("created_at")
        .first()
    )

    if not notification:
        return Response({"notification": None})

    notification.is_read = True
    notification.save(update_fields=["is_read"])

    return Response(
        {
            "notification": {
                "id": notification.id,
                "message": notification.message,
                "level": notification.level,
                "created_at": notification.created_at.isoformat(),
            }
        }
    )


@api_view(["GET"])
def notification_list_view(request):
    notifications = UserNotification.objects.filter(user=request.user).order_by("-created_at")[:20]
    return Response(
        {
            "notifications": [
                {
                    "id": item.id,
                    "message": item.message,
                    "level": item.level,
                    "is_read": item.is_read,
                    "created_at": item.created_at.isoformat(),
                }
                for item in notifications
            ]
        }
    )


@api_view(["POST"])
def notification_mark_read_view(request):
    notification_id = request.data.get("notification_id")
    if notification_id is None:
        return Response({"detail": "notification_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    notification = UserNotification.objects.filter(id=notification_id, user=request.user).first()
    if not notification:
        return Response({"detail": "Notification not found."}, status=status.HTTP_404_NOT_FOUND)

    if not notification.is_read:
        notification.is_read = True
        notification.save(update_fields=["is_read"])

    return Response({"detail": "Notification marked as read."})


@api_view(["POST"])
def notification_clear_view(request):
    UserNotification.objects.filter(user=request.user).delete()
    return Response({"detail": "Notifications cleared."})


def _serialize_admin_premium_submission(item: PremiumPaymentSubmission):
    now = timezone.now()
    lifecycle_status = "active" if item.status == "approved" and item.expires_at and item.expires_at > now else "ended"
    return {
        "id": item.id,
        "user_id": item.user_id,
        "username": item.user.username,
        "email": item.user.email,
        "payment_method": item.payment_method,
        "payment_method_label": item.get_payment_method_display(),
        "billing_cycle": item.billing_cycle,
        "billing_cycle_label": item.get_billing_cycle_display(),
        "amount_inr": item.amount_inr,
        "transaction_id": item.transaction_id,
        "status": item.status,
        "lifecycle_status": lifecycle_status,
        "admin_note": item.admin_note,
        "reviewed_by": item.reviewed_by.username if item.reviewed_by else None,
        "reviewed_at": item.reviewed_at.isoformat() if item.reviewed_at else None,
        "activated_at": item.activated_at.isoformat() if item.activated_at else None,
        "expires_at": item.expires_at.isoformat() if item.expires_at else None,
        "created_at": item.created_at.isoformat(),
    }


@api_view(["GET", "POST"])
def premium_payment_submission_view(request):
    if request.method == "GET":
        now = timezone.now()
        has_active_premium = _sync_user_premium_membership(request.user)
        pending_submission = request.user.premium_payment_submissions.filter(status="pending").order_by("-created_at").first()
        pending_payload = PremiumPaymentSubmissionSerializer(pending_submission).data if pending_submission else None

        approved_subscriptions = request.user.premium_payment_submissions.filter(status="approved").order_by("-activated_at", "-created_at")
        subscriptions_payload = []
        for item in approved_subscriptions:
            item_payload = PremiumPaymentSubmissionSerializer(item).data
            item_payload["lifecycle_status"] = "active" if item.expires_at and item.expires_at > now else "ended"
            subscriptions_payload.append(item_payload)

        return Response(
            {
                "submission": pending_payload,
                "subscriptions": subscriptions_payload,
                "is_premium_member": bool(has_active_premium),
            }
        )

    serializer = PremiumPaymentSubmissionCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    pending_submission = request.user.premium_payment_submissions.filter(status="pending").first()
    if pending_submission:
        return Response(
            {
                "detail": "You already have a payment verification request pending review.",
                "submission": PremiumPaymentSubmissionSerializer(pending_submission).data,
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    billing_cycle = serializer.validated_data["billing_cycle"]
    amount_inr = 299 if billing_cycle == "monthly" else 2199
    transaction_id = serializer.validated_data["transaction_id"]

    if PremiumPaymentSubmission.objects.filter(transaction_id__iexact=transaction_id).exists():
        return Response(
            {"detail": "This transaction ID is already submitted for verification."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        submission = PremiumPaymentSubmission.objects.create(
            user=request.user,
            payment_method=serializer.validated_data["payment_method"],
            billing_cycle=billing_cycle,
            amount_inr=amount_inr,
            transaction_id=transaction_id,
            status="pending",
        )
    except IntegrityError:
        return Response(
            {"detail": "This transaction ID is already submitted for verification."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return Response(
        {
            "detail": "Wait for short time, we are verifying your payment.",
            "submission": PremiumPaymentSubmissionSerializer(submission).data,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
def admin_premium_submissions_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    limit_param = request.query_params.get("limit", "120")
    try:
        limit = int(limit_param)
    except (TypeError, ValueError):
        limit = 120
    limit = max(10, min(limit, 250))

    submissions_qs = PremiumPaymentSubmission.objects.select_related("user", "reviewed_by").order_by("-created_at")
    submissions = list(submissions_qs[:limit])

    return Response(
        {
            "summary": {
                "total": submissions_qs.count(),
                "pending": submissions_qs.filter(status="pending").count(),
                "approved": submissions_qs.filter(status="approved").count(),
                "rejected": submissions_qs.filter(status="rejected").count(),
            },
            "submissions": [_serialize_admin_premium_submission(item) for item in submissions],
        }
    )


@api_view(["POST"])
def admin_premium_submission_action_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    submission_id = request.data.get("submission_id")
    action = str(request.data.get("action", "")).strip().lower()
    admin_note = str(request.data.get("admin_note", "")).strip()

    if submission_id in (None, ""):
        return Response({"detail": "submission_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    if action not in {"approve", "reject"}:
        return Response({"detail": "action must be either 'approve' or 'reject'."}, status=status.HTTP_400_BAD_REQUEST)

    submission = (
        PremiumPaymentSubmission.objects.select_related("user", "reviewed_by")
        .filter(id=submission_id)
        .first()
    )
    if not submission:
        return Response({"detail": "Submission not found."}, status=status.HTTP_404_NOT_FOUND)

    if submission.status != "pending":
        return Response({"detail": "Only pending submissions can be reviewed."}, status=status.HTTP_400_BAD_REQUEST)

    submission.admin_note = admin_note[:220]
    if action == "approve":
        submission.approve(request.user)
        detail = "Premium payment approved. Premium has been activated."
    else:
        submission.reject(request.user)
        detail = "Premium payment rejected."

    submission.refresh_from_db(fields=["status", "admin_note", "reviewed_at", "reviewed_by", "activated_at", "expires_at"])

    return Response(
        {
            "detail": detail,
            "submission": _serialize_admin_premium_submission(submission),
        }
    )


@api_view(["POST"])
def admin_premium_submission_reply_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    submission_id_raw = request.data.get("submission_id")
    reply_message = str(request.data.get("message") or "").strip()

    try:
        submission_id = int(submission_id_raw)
    except (TypeError, ValueError):
        return Response({"detail": "Invalid submission id."}, status=status.HTTP_400_BAD_REQUEST)

    if not reply_message:
        return Response({"detail": "Reply message is required."}, status=status.HTTP_400_BAD_REQUEST)

    if len(reply_message) > 500:
        return Response({"detail": "Reply message is too long (max 500 chars)."}, status=status.HTTP_400_BAD_REQUEST)

    submission = PremiumPaymentSubmission.objects.select_related("user").filter(id=submission_id).first()
    if not submission:
        return Response({"detail": "Submission not found."}, status=status.HTTP_404_NOT_FOUND)

    UserNotification.objects.create(
        user=submission.user,
        level="info",
        message=f"Team Hartsy: {reply_message}",
    )

    return Response(
        {
            "status": "sent",
            "submission_id": submission.id,
            "username": submission.user.username,
        },
        status=status.HTTP_200_OK,
    )
