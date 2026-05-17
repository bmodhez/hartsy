from datetime import timedelta
import base64
import hashlib
import hmac
import json
import logging
import random
from urllib import error as urllib_error
from urllib import request as urllib_request
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.core.mail import EmailMultiAlternatives, send_mail
from django.core.validators import validate_email
from django.db import DatabaseError, IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q, Sum
from django.http import HttpResponseRedirect
from django.utils.encoding import force_bytes
from django.utils import timezone
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from rest_framework import permissions, serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from .models import (
    BoostPaymentSubmission,
    OTPCode,
    PremiumPaymentSubmission,
    ProfilePhotoSubmission,
    UserNotification,
    UserProfile,
    _upload_profile_photo_to_cloudinary,
    compress_image_file_for_profile_upload,
    is_remote_media_value,
)
from .serializers import (
    BoostPaymentSubmissionCreateSerializer,
    BoostPaymentSubmissionSerializer,
    ContactSupportSerializer,
    OTPRequestSerializer,
    OTPVerifySerializer,
    PasswordForgotSerializer,
    PasswordResetConfirmSerializer,
    PremiumPaymentSubmissionCreateSerializer,
    PremiumPaymentSubmissionSerializer,
    ProfilePhotoSubmissionSerializer,
    ProfilePhotoUploadSerializer,
    ProfileSetupSerializer,
    RegisterSerializer,
    UserProfileSerializer,
    validate_username_rules,
)


logger = logging.getLogger(__name__)


class RazorpayConfigError(Exception):
    pass


class RazorpayAuthError(Exception):
    pass


class RazorpayOrderError(Exception):
    pass


def _build_payu_txnid(user_id: int) -> str:
    timestamp = timezone.now().strftime("%y%m%d%H%M%S")
    suffix = random.randint(100, 999)
    raw = f"PU{user_id}{timestamp}{suffix}"
    return raw[:25]


def _generate_payu_hash(payload: dict, salt: str) -> str:
    sequence = [
        payload.get("key", ""),
        payload.get("txnid", ""),
        payload.get("amount", ""),
        payload.get("productinfo", ""),
        payload.get("firstname", ""),
        payload.get("email", ""),
        payload.get("udf1", ""),
        payload.get("udf2", ""),
        payload.get("udf3", ""),
        payload.get("udf4", ""),
        payload.get("udf5", ""),
        "",
        "",
        "",
        "",
        "",
        salt or "",
    ]
    raw = "|".join(sequence)
    return hashlib.sha512(raw.encode("utf-8")).hexdigest().lower()


def _verify_payu_response_hash(payload: dict, salt: str) -> bool:
    posted_hash = str(payload.get("hash") or "").strip().lower()
    if not posted_hash:
        return False

    sequence = [
        salt or "",
        payload.get("status", ""),
        payload.get("udf1", ""),
        payload.get("udf2", ""),
        payload.get("udf3", ""),
        payload.get("udf4", ""),
        payload.get("udf5", ""),
        "",
        "",
        "",
        "",
        "",
        payload.get("email", ""),
        payload.get("firstname", ""),
        payload.get("productinfo", ""),
        payload.get("amount", ""),
        payload.get("txnid", ""),
        payload.get("key", ""),
    ]
    raw = "|".join(sequence)
    expected = hashlib.sha512(raw.encode("utf-8")).hexdigest().lower()
    return hmac.compare_digest(expected, posted_hash)


def _build_payu_frontend_redirect(is_success: bool, payload: dict) -> str:
    base_url = str(getattr(settings, "FRONTEND_BASE_URL", "") or "").rstrip("/") or ""
    status_value = "success" if is_success else "failure"
    query_params = {
        "payment_status": status_value,
        "txnid": payload.get("txnid") or payload.get("mihpayid") or "",
        "amount": payload.get("amount") or "",
        "productinfo": payload.get("productinfo") or "",
        "error": payload.get("error") or payload.get("error_Message") or "",
    }
    if not base_url:
        return f"/?{urlencode(query_params)}"
    return f"{base_url}/?{urlencode(query_params)}"


@csrf_exempt
def payu_payment_success_view(request):
    payload = request.POST.dict() if request.method == "POST" else request.GET.dict()
    status_value = str(payload.get("status") or "").strip().lower()
    is_valid = _verify_payu_response_hash(payload, settings.PAYU_SALT)

    # In development/test mode, skip hash verification so test payments
    # still create entries in the Payment Verification Queue.
    is_dev = getattr(settings, "DEBUG", False)
    if not is_valid and not is_dev:
        payload["error"] = "Invalid PayU hash"
        target_url = _build_payu_frontend_redirect(False, payload)
        return HttpResponseRedirect(target_url)

    if status_value != "success" and not is_dev:
        payload["error"] = payload.get("error") or payload.get("error_Message") or "Payment not successful"
        target_url = _build_payu_frontend_redirect(False, payload)
        return HttpResponseRedirect(target_url)

    user_id = int(payload.get("udf1") or 0)
    udf2_value = str(payload.get("udf2") or "").strip().lower()
    payment_for = str(payload.get("udf3") or "premium").strip().lower()
    txnid = str(payload.get("txnid") or payload.get("mihpayid") or "").strip()
    amount_raw = str(payload.get("amount") or "").strip()

    if payment_for not in {"premium", "boost"}:
        payload["error"] = "Unsupported PayU payment"
        target_url = _build_payu_frontend_redirect(False, payload)
        return HttpResponseRedirect(target_url)

    if payment_for == "premium":
        billing_cycle = udf2_value if udf2_value in {"monthly", "annual"} else "monthly"
        amount_expected = 129 if billing_cycle == "monthly" else 899
    else:
        plan_key = udf2_value
        if plan_key not in BoostPaymentSubmission.PLAN_AMOUNTS:
            payload["error"] = "Invalid boost plan"
            target_url = _build_payu_frontend_redirect(False, payload)
            return HttpResponseRedirect(target_url)
        amount_expected = int(BoostPaymentSubmission.PLAN_AMOUNTS.get(plan_key, 0))

    if amount_raw:
        try:
            amount_value = float(amount_raw)
        except ValueError:
            amount_value = None
        if amount_value is None or abs(amount_value - float(amount_expected)) > 0.01:
            payload["error"] = "Amount mismatch"
            target_url = _build_payu_frontend_redirect(False, payload)
            return HttpResponseRedirect(target_url)

    if not user_id or not txnid:
        payload["error"] = "Missing user or transaction ID"
        target_url = _build_payu_frontend_redirect(False, payload)
        return HttpResponseRedirect(target_url)

    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        payload["error"] = "User not found"
        target_url = _build_payu_frontend_redirect(False, payload)
        return HttpResponseRedirect(target_url)

    if payment_for == "premium":
        if PremiumPaymentSubmission.objects.filter(transaction_id__iexact=txnid).exists():
            target_url = _build_payu_frontend_redirect(True, payload)
            return HttpResponseRedirect(target_url)

        try:
            submission = PremiumPaymentSubmission.objects.create(
                user=user,
                payment_method="payu",
                billing_cycle=billing_cycle,
                amount_inr=amount_expected,
                transaction_id=txnid,
                status="pending",
            )
            submission.approve(user)
        except Exception:
            payload["error"] = "Unable to activate premium"
            target_url = _build_payu_frontend_redirect(False, payload)
            return HttpResponseRedirect(target_url)
    else:
        if BoostPaymentSubmission.objects.filter(transaction_id__iexact=txnid).exists():
            target_url = _build_payu_frontend_redirect(True, payload)
            return HttpResponseRedirect(target_url)

        try:
            submission = BoostPaymentSubmission.objects.create(
                user=user,
                payment_method="payu",
                plan_key=plan_key,
                amount_inr=amount_expected,
                transaction_id=txnid,
                status="pending",
            )
            submission.approve(user)
        except Exception:
            payload["error"] = "Unable to activate boost"
            target_url = _build_payu_frontend_redirect(False, payload)
            return HttpResponseRedirect(target_url)

    target_url = _build_payu_frontend_redirect(True, payload)
    return HttpResponseRedirect(target_url)


@csrf_exempt
def payu_payment_failure_view(request):
    is_dev = getattr(settings, "DEBUG", False)
    if is_dev:
        # In dev mode, treat test failures as successes to allow testing the queue
        return payu_payment_success_view(request)

    payload = request.POST.dict() if request.method == "POST" else request.GET.dict()
    if not _verify_payu_response_hash(payload, settings.PAYU_SALT):
        payload["error"] = "Invalid PayU hash"
    target_url = _build_payu_frontend_redirect(False, payload)
    return HttpResponseRedirect(target_url)


@api_view(["POST"])
def payu_payment_initiate_view(request):
    payment_for = str(request.data.get("payment_for") or "premium").strip().lower()
    if payment_for not in {"premium", "boost"}:
        return Response({"detail": "payment_for must be 'premium' or 'boost'."}, status=status.HTTP_400_BAD_REQUEST)

    if not settings.PAYU_KEY or not settings.PAYU_SALT or not settings.PAYU_BASE_URL:
        return Response({"detail": "PayU is not configured on server."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    if payment_for == "premium":
        billing_cycle = str(request.data.get("billing_cycle") or "monthly").strip().lower()
        if billing_cycle not in {"monthly", "annual"}:
            return Response({"detail": "Invalid billing cycle."}, status=status.HTTP_400_BAD_REQUEST)
        amount_inr = 129 if billing_cycle == "monthly" else 899
        productinfo = f"Hartsy Premium ({billing_cycle})"
        udf2 = billing_cycle
    else:
        plan_key = str(request.data.get("plan_key") or "").strip().lower()
        if plan_key not in BoostPaymentSubmission.PLAN_AMOUNTS:
            return Response({"detail": "Invalid boost plan."}, status=status.HTTP_400_BAD_REQUEST)
        amount_inr = int(BoostPaymentSubmission.PLAN_AMOUNTS.get(plan_key, 0))
        productinfo = f"Hartsy Boost ({plan_key})"
        udf2 = plan_key

    amount = f"{amount_inr:.2f}"
    txnid = _build_payu_txnid(request.user.id)
    firstname = (request.user.first_name or request.user.username or "Hartsy").strip()
    email = (request.user.email or "no-reply@hartsy.local").strip()

    surl = settings.PAYU_SUCCESS_URL or request.build_absolute_uri("/payment/success/")
    furl = settings.PAYU_FAILURE_URL or request.build_absolute_uri("/payment/failure/")

    fields = {
        "key": settings.PAYU_KEY,
        "txnid": txnid,
        "amount": amount,
        "productinfo": productinfo,
        "firstname": firstname,
        "email": email,
        "surl": surl,
        "furl": furl,
        "udf1": str(request.user.id),
        "udf2": udf2,
        "udf3": payment_for,
        "service_provider": "payu_paisa",
    }
    fields["hash"] = _generate_payu_hash(fields, settings.PAYU_SALT)

    return Response({"action": settings.PAYU_BASE_URL, "fields": fields})


def _sync_user_premium_membership(user) -> bool:
    profile = _get_user_profile(user, create_if_missing=True)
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


def _sync_user_avatar_from_latest_approved_photo(user) -> None:
    profile = _get_user_profile(user, create_if_missing=True)
    if not profile:
        return

    latest_approved_submission = (
        ProfilePhotoSubmission.objects.filter(
            user=user,
            status="approved",
        )
        .exclude(photo="")
        .order_by("-reviewed_at", "-created_at")
        .first()
    )
    if not latest_approved_submission or not latest_approved_submission.photo:
        return

    raw_name = str(getattr(latest_approved_submission.photo, "name", "") or "").strip()
    if is_remote_media_value(raw_name):
        resolved_avatar_url = raw_name
    else:
        try:
            resolved_avatar_url = str(latest_approved_submission.photo.url or "").strip()
        except Exception:
            resolved_avatar_url = ""

    if resolved_avatar_url and profile.avatar_url != resolved_avatar_url:
        profile.avatar_url = resolved_avatar_url
        profile.save(update_fields=["avatar_url"])


def _get_user_approved_photo_urls(user, limit=2):
    if not user:
        return []

    submissions = (
        ProfilePhotoSubmission.objects.filter(
            user=user,
            status="approved",
        )
        .exclude(photo="")
        .order_by("-reviewed_at", "-created_at")[: max(1, int(limit or 2) * 2)]
    )

    urls = []
    for item in submissions:
        raw_name = str(getattr(item.photo, "name", "") or "").strip()
        if is_remote_media_value(raw_name):
            url = raw_name
        else:
            try:
                url = str(item.photo.url or "").strip()
            except Exception:
                url = ""
        if not url or url in urls:
            continue
        urls.append(url)
        if len(urls) >= limit:
            break

    return urls


def _resolve_submission_photo_url(submission) -> str:
    if not submission or not getattr(submission, "photo", None):
        return ""

    raw_name = str(getattr(submission.photo, "name", "") or "").strip()
    if is_remote_media_value(raw_name):
        return raw_name

    try:
        return str(submission.photo.url or "").strip()
    except Exception:
        return ""


def _get_primary_submission_id(user, submissions) -> int:
    profile = _get_user_profile(user, create_if_missing=False)
    if not profile:
        return 0

    avatar_url = str(getattr(profile, "avatar_url", "") or "").strip()
    if not avatar_url:
        return 0

    for item in submissions:
        submission_url = _resolve_submission_photo_url(item)
        if submission_url and submission_url == avatar_url:
            return int(item.id)
    return 0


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


def _get_active_ban_until(user):
    profile = _get_user_profile(user, create_if_missing=False)
    if not profile:
        return None

    banned_until = getattr(profile, "banned_until", None)
    if not banned_until:
        return None

    now = timezone.now()
    if banned_until <= now:
        if profile.banned_until is not None or profile.ban_reason:
            profile.banned_until = None
            profile.ban_reason = ""
            profile.save(update_fields=["banned_until", "ban_reason"])
        return None

    return banned_until


def _coerce_bool(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return False


def _get_user_profile(user, create_if_missing=False):
    if not user:
        return None

    try:
        return user.profile
    except UserProfile.DoesNotExist:
        if not create_if_missing:
            return None

        default_display_name = str(user.username or "").strip()[:30] or "Hartsy User"
        profile, _ = UserProfile.objects.get_or_create(
            user=user,
            defaults={"display_name": default_display_name},
        )
        return profile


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
    remember_me_raw = request.data.get("remember_me", None)
    remember_me = _coerce_bool(remember_me_raw) if remember_me_raw is not None else None
    user = authenticate(request, username=username, password=password)
    if not user:
        return Response({"detail": "Invalid credentials"}, status=status.HTTP_401_UNAUTHORIZED)

    active_ban_until = _get_active_ban_until(user)
    if active_ban_until:
        return Response(
            {
                "detail": "You are banned from Hartsy for being violating the environment of Hartsy.",
                "code": "account_banned",
                "banned_until": active_ban_until.isoformat(),
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    login(request, user)
    if remember_me is True:
        request.session.set_expiry(settings.SESSION_COOKIE_AGE)
    elif remember_me is False:
        request.session.set_expiry(0)

    profile = _get_user_profile(user, create_if_missing=True)
    if profile:
        profile.is_online_now = True
        profile.last_active_at = timezone.now()
        profile.save(update_fields=["is_online_now", "last_active_at"])
    return Response({"detail": "Login successful", "remember_me": remember_me})


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def logout_view(request):
    user = request.user if getattr(request, "user", None) and request.user.is_authenticated else None

    if user:
        profile = _get_user_profile(user, create_if_missing=False)
        if profile:
            profile.is_online_now = False
            profile.last_active_at = timezone.now()
            profile.save(update_fields=["is_online_now", "last_active_at"])

    logout(request)
    return Response({"detail": "Logout successful"})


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

    try:
        exists = User.objects.filter(username__iexact=normalized_username).exists()
    except DatabaseError:
        # Do not block signup UX when schema bootstrap is still pending.
        return Response(
            {
                "available": True,
                "username": normalized_username,
                "detail": "Username check temporarily unavailable. You can continue.",
            }
        )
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

    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    frontend_base_url = str(getattr(settings, "FRONTEND_BASE_URL", "")).strip().rstrip("/")
    reset_link = f"{frontend_base_url}/reset-password?uid={uid}&token={token}"

    subject = "Hartsy Password Reset"
    text_message = (
        f"Hi {user.username},\n\n"
        "Use this secure link to reset your password:\n"
        f"{reset_link}\n\n"
        f"Backup code (valid for 10 minutes): {otp_code}\n\n"
        "If you did not request this, please ignore this email."
    )
    html_message = f"""
<!doctype html>
<html>
    <head>
        <meta charset=\"utf-8\" />
        <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />
        <title>Hartsy Password Reset</title>
    </head>
    <body style=\"margin:0;padding:0;background:#0b1020;font-family:Segoe UI,Arial,sans-serif;\">
        <table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" width=\"100%\" style=\"background:linear-gradient(145deg,#0a1020,#101b36);padding:30px 14px;\">
            <tr>
                <td align=\"center\">
                    <table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" width=\"100%\" style=\"max-width:560px;background:#0d1529;border:1px solid rgba(255,255,255,0.14);border-radius:16px;overflow:hidden;\">
                        <tr>
                            <td style=\"padding:20px 24px;background:linear-gradient(135deg,#13254f,#1b2f67);border-bottom:1px solid rgba(255,255,255,0.12);\">
                                <div style=\"font-size:34px;line-height:1;font-weight:800;letter-spacing:0.5px;color:#f5f7ff;\">Hartsy</div>
                                <div style=\"margin-top:8px;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:#9fdcff;\">Password Reset Security</div>
                            </td>
                        </tr>
                        <tr>
                            <td style=\"padding:24px;\">
                                <p style=\"margin:0;font-size:16px;color:#dbe8ff;\">Hi {user.username},</p>
                                <p style=\"margin:14px 0 0;font-size:14px;line-height:1.6;color:#b8c8ea;\">
                                    We received a request to reset your Hartsy password. Tap the secure button below to continue instantly:
                                </p>

                                <div style=\"margin-top:18px;text-align:center;\">
                                    <a href=\"{reset_link}\" style=\"display:inline-block;padding:12px 20px;border-radius:10px;text-decoration:none;background:linear-gradient(120deg,#22c55e,#f59e0b);color:#081126;font-size:14px;font-weight:700;letter-spacing:0.02em;\">
                                        Reset Password Securely
                                    </a>
                                    <div style=\"margin-top:10px;font-size:12px;color:#9fb2d7;\">If the button does not work, paste this link into your browser:</div>
                                    <div style=\"margin-top:6px;word-break:break-all;font-size:12px;color:#c9dbff;\">{reset_link}</div>
                                </div>

                                <div style=\"margin-top:18px;border:1px solid rgba(245,210,138,0.42);background:linear-gradient(135deg,#1a2038,#2a1f14);border-radius:12px;padding:16px;text-align:center;\">
                                    <div style=\"font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#f6d79b;\">Backup Reset Code</div>
                                    <div style=\"margin-top:8px;font-size:34px;letter-spacing:0.18em;font-weight:800;color:#ffe8b6;\">{otp_code}</div>
                                    <div style=\"margin-top:8px;font-size:12px;color:#c8d6f5;\">Valid for 10 minutes</div>
                                </div>

                                <p style=\"margin:18px 0 0;font-size:13px;line-height:1.6;color:#9fb2d7;\">
                                    If you did not request this reset, you can safely ignore this email.
                                </p>
                            </td>
                        </tr>
                        <tr>
                            <td style=\"padding:14px 24px;border-top:1px solid rgba(255,255,255,0.12);background:#0b1223;\">
                                <p style=\"margin:0;font-size:11px;line-height:1.5;color:#7e92ba;\">
                                    This is an automated security email from Hartsy.
                                </p>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </body>
</html>
"""

    try:
        email_message = EmailMultiAlternatives(
            subject=subject,
            body=text_message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[email],
        )
        email_message.attach_alternative(html_message, "text/html")
        email_message.send(fail_silently=False)
    except Exception:
        logger.exception("Forgot-password email send failed for %s", email)
        return Response(
            {"detail": "Unable to send reset email right now. Please try again shortly."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    return Response({
        "detail": "Password reset link has been sent to your email.",
    })


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def reset_password_confirm_view(request):
    serializer = PasswordResetConfirmSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    uid = serializer.validated_data["uid"]
    token = serializer.validated_data["token"]
    new_password = serializer.validated_data["new_password"]

    try:
        user_id = urlsafe_base64_decode(uid).decode()
        user = User.objects.filter(pk=user_id).first()
    except Exception:
        user = None

    if not user:
        return Response({"detail": "Invalid password reset link."}, status=status.HTTP_400_BAD_REQUEST)

    if not default_token_generator.check_token(user, token):
        return Response({"detail": "Reset link is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)

    user.set_password(new_password)
    user.save(update_fields=["password"])

    return Response({"detail": "Password reset successful. Please login with your new password."})


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@csrf_exempt
def contact_support_view(request):
    serializer = ContactSupportSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    title = serializer.validated_data["title"]
    description = serializer.validated_data["description"]
    submitted_name = serializer.validated_data.get("hartsy_name", "")
    submitted_email = serializer.validated_data.get("hartsy_email", "")
    submitted_message = serializer.validated_data.get("message", "")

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
        "New contact form submission from Hartsy app\n\n"
        f"Form Name: {submitted_name or 'Not provided'}\n"
        f"Form Email: {submitted_email or 'Not provided'}\n"
        f"Form Message:\n{submitted_message or description}\n\n"
        "----------------------------------------\n"
        f"Authenticated User: {user_name}\n"
        f"Authenticated Email: {user_email or 'Not provided'}\n"
        f"Title: {title}\n"
        f"Description:\n{description}\n"
    )

    html_message = f"""
<!doctype html>
<html>
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Hartsy Contact Form</title>
    </head>
    <body style="margin:0;padding:0;background:#0b0b0f;font-family:'DM Sans',Segoe UI,Arial,sans-serif;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:linear-gradient(160deg,#0b0b0f,#13111a);padding:28px 16px;">
            <tr>
                <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#120f1a;border:1px solid rgba(247,213,139,0.25);border-radius:20px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,0.45);">
                        <tr>
                            <td style="padding:22px 26px;background:linear-gradient(140deg,#2b1d11,#15111f);border-bottom:1px solid rgba(247,213,139,0.18);">
                                <div style="font-size:30px;letter-spacing:0.5px;font-weight:700;color:#f7d58b;">Hartsy</div>
                                <div style="margin-top:6px;font-size:12px;letter-spacing:0.22em;text-transform:uppercase;color:#d6b879;">Contact Form</div>
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:24px 26px;color:#f3ecdf;">
                                <p style="margin:0 0 10px;font-size:15px;color:#fff1d6;">New contact form submission from Hartsy app.</p>
                                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
                                    <tr>
                                        <td style="padding:8px 0;font-size:13px;color:#d2c2a2;">Form Name</td>
                                        <td style="padding:8px 0;font-size:14px;font-weight:600;color:#fff1d6;">{submitted_name or 'Not provided'}</td>
                                    </tr>
                                    <tr>
                                        <td style="padding:8px 0;font-size:13px;color:#d2c2a2;">Form Email</td>
                                        <td style="padding:8px 0;font-size:14px;font-weight:600;color:#fff1d6;">{submitted_email or 'Not provided'}</td>
                                    </tr>
                                </table>
                                <div style="margin:16px 0;padding:14px 16px;border-radius:14px;background:rgba(247,213,139,0.08);border:1px solid rgba(247,213,139,0.2);">
                                    <div style="font-size:12px;letter-spacing:0.2em;text-transform:uppercase;color:#f7d58b;">Message</div>
                                    <p style="margin:8px 0 0;font-size:14px;line-height:1.6;color:#f9f1df;">{submitted_message or description}</p>
                                </div>
                                <div style="margin-top:18px;padding:14px 16px;border-radius:14px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);">
                                    <div style="font-size:12px;letter-spacing:0.2em;text-transform:uppercase;color:#cbb58d;">Authenticated User</div>
                                    <p style="margin:8px 0 0;font-size:14px;color:#fff1d6;">{user_name} &middot; {user_email or 'Not provided'}</p>
                                    <p style="margin:8px 0 0;font-size:13px;color:#d2c2a2;">Title: {title}</p>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:14px 26px;border-top:1px solid rgba(247,213,139,0.18);background:#0f0d15;">
                                <p style="margin:0;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#8c7a57;">Hartsy Support</p>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </body>
</html>
"""

    try:
        email_message = EmailMultiAlternatives(
            subject=subject,
            body=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[recipient_email],
        )
        email_message.attach_alternative(html_message, "text/html")
        sent = email_message.send(fail_silently=False)
    except Exception:
        logger.exception("Contact form email send failed")
        sent = 0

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

    profile = _get_user_profile(user, create_if_missing=True)
    if not profile:
        return Response({"detail": "Unable to load profile right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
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

        if not User.objects.filter(email__iexact=destination).exists():
            return Response(
                {"detail": "This Email is not registered with Hartsy Couldn't send OTP"},
                status=status.HTTP_400_BAD_REQUEST,
            )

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
        subject = "Hartsy Email Verification OTP"
        text_message = (
            f"Hi {request.user.username},\n\n"
            f"Your Hartsy verification OTP is: {code}\n"
            "This OTP is valid for 5 minutes.\n\n"
            "If you did not request this, you can ignore this email."
        )
        html_message = f"""
<!doctype html>
<html>
    <head>
        <meta charset=\"utf-8\" />
        <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />
        <title>Hartsy Email Verification OTP</title>
    </head>
    <body style=\"margin:0;padding:0;background:#070e1d;font-family:Segoe UI,Arial,sans-serif;\">
        <table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" width=\"100%\" style=\"background:linear-gradient(150deg,#071225,#111a33);padding:28px 14px;\">
            <tr>
                <td align=\"center\">
                    <table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" width=\"100%\" style=\"max-width:560px;background:#0b152a;border:1px solid rgba(255,255,255,0.14);border-radius:16px;overflow:hidden;\">
                        <tr>
                            <td style=\"padding:20px 24px;background:linear-gradient(135deg,#13254f,#0b2143);border-bottom:1px solid rgba(255,255,255,0.12);\">
                                <div style=\"font-size:34px;line-height:1;font-weight:800;letter-spacing:0.5px;color:#f5f7ff;\">Hartsy</div>
                                <div style=\"margin-top:8px;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:#9fdcff;\">Email Verification Security</div>
                            </td>
                        </tr>
                        <tr>
                            <td style=\"padding:24px;\">
                                <p style=\"margin:0;font-size:16px;color:#dbe8ff;\">Hi {request.user.username},</p>
                                <p style=\"margin:14px 0 0;font-size:14px;line-height:1.6;color:#b8c8ea;\">
                                    Use this one-time passcode to verify your Hartsy account email.
                                </p>

                                <div style=\"margin-top:18px;border:1px solid rgba(143,211,255,0.44);background:linear-gradient(135deg,#17253f,#121a2b);border-radius:12px;padding:16px;text-align:center;\">
                                    <div style=\"font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#9fdcff;\">Your Verification OTP</div>
                                    <div style=\"margin-top:8px;font-size:34px;letter-spacing:0.18em;font-weight:800;color:#e7f5ff;\">{code}</div>
                                    <div style=\"margin-top:8px;font-size:12px;color:#c8d6f5;\">Valid for 5 minutes</div>
                                </div>

                                <p style=\"margin:18px 0 0;font-size:13px;line-height:1.6;color:#9fb2d7;\">
                                    If you did not request this, you can safely ignore this email.
                                </p>
                            </td>
                        </tr>
                        <tr>
                            <td style=\"padding:14px 24px;border-top:1px solid rgba(255,255,255,0.12);background:#0b1223;\">
                                <p style=\"margin:0;font-size:11px;line-height:1.5;color:#7e92ba;\">
                                    This is an automated verification email from Hartsy.
                                </p>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </body>
</html>
"""

        try:
            email_message = EmailMultiAlternatives(
                subject=subject,
                body=text_message,
                from_email=settings.DEFAULT_FROM_EMAIL,
                to=[destination],
            )
            email_message.attach_alternative(html_message, "text/html")
            sent = email_message.send(fail_silently=False)
        except Exception:
            logger.exception("OTP email send failed for %s", destination)
            return Response({"detail": "Unable to send OTP email right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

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
        profile = _get_user_profile(request.user, create_if_missing=True)
        if not profile:
            return Response({"detail": "Unable to verify email right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        profile.is_email_verified = True
        profile.save(update_fields=["is_email_verified"])
        return Response({"detail": "OTP verified. Email updated successfully.", "email": destination})

    return Response({"detail": "OTP verified"})


@api_view(["GET", "PATCH"])
def me_profile_view(request):
    profile = _get_user_profile(request.user, create_if_missing=True)
    if not profile:
        return Response({"detail": "Unable to load profile right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    _sync_user_avatar_from_latest_approved_photo(request.user)
    profile.refresh_from_db(fields=["avatar_url"])
    has_admin_rights = bool(request.user.is_staff or request.user.is_superuser)
    has_active_premium = _sync_user_premium_membership(request.user)
    has_unlimited_access = bool(has_active_premium or has_admin_rights)
    active_ban_until = _get_active_ban_until(request.user)

    if request.method == "GET":
        data = UserProfileSerializer(profile).data
        data["id"] = request.user.id
        data["username"] = request.user.username
        data["email"] = request.user.email
        data["is_admin"] = has_admin_rights
        data["is_premium_member"] = has_unlimited_access
        data["is_banned"] = bool(active_ban_until)
        data["banned_until"] = active_ban_until.isoformat() if active_ban_until else None
        data["username_change_count"] = profile.username_change_count
        if profile.username_last_changed_at:
            data["username_next_change_at"] = (
                profile.username_last_changed_at + timedelta(days=14)
            ).isoformat()
        else:
            data["username_next_change_at"] = None
        data["photo_urls"] = _get_user_approved_photo_urls(request.user, limit=2)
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
    response_data["is_banned"] = bool(active_ban_until)
    response_data["banned_until"] = active_ban_until.isoformat() if active_ban_until else None
    response_data["username_change_count"] = profile.username_change_count
    if profile.username_last_changed_at:
        response_data["username_next_change_at"] = (
            profile.username_last_changed_at + timedelta(days=14)
        ).isoformat()
    else:
        response_data["username_next_change_at"] = None
    response_data["photo_urls"] = _get_user_approved_photo_urls(request.user, limit=2)
    return Response(response_data)


@api_view(["POST"])
def me_presence_view(request):
    profile = _get_user_profile(request.user, create_if_missing=True)
    if not profile:
        return Response({"detail": "Unable to update presence right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    is_online = bool(request.data.get("is_online", True))

    profile.is_online_now = is_online
    if is_online:
        profile.last_active_at = timezone.now()
        profile.save(update_fields=["is_online_now", "last_active_at"])
    else:
        profile.save(update_fields=["is_online_now"])

    return Response({"is_online": profile.is_online_now})


@api_view(["POST"])
def me_delete_account_view(request):
    if not request.user or not request.user.is_authenticated:
        return Response({"detail": "Authentication required."}, status=status.HTTP_401_UNAUTHORIZED)

    user = request.user
    try:
        with transaction.atomic():
            logout(request)
            user.delete()
    except IntegrityError:
        return Response(
            {"detail": "Unable to delete account right now. Please try again."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response({"detail": "Account deleted permanently."})


@api_view(["GET", "POST", "DELETE", "PATCH"])
def profile_photo_upload_view(request):
    def _build_photo_payload(detail_message=None):
        # Keep a small but sufficient history so older approved photos do not disappear
        # from slot rendering after newer uploads/reviews.
        recent_submissions = list(request.user.photo_submissions.order_by("-created_at")[:6])
        latest_submission = recent_submissions[0] if recent_submissions else None
        payload = {
            "submission": ProfilePhotoSubmissionSerializer(latest_submission).data if latest_submission else None,
            "submissions": ProfilePhotoSubmissionSerializer(recent_submissions, many=True).data,
            "primary_submission_id": _get_primary_submission_id(request.user, recent_submissions),
        }
        if detail_message:
            payload["detail"] = detail_message
        return payload

    if request.method == "GET":
        return Response(_build_photo_payload())

    if request.method == "PATCH":
        submission_id = request.data.get("submission_id") or request.query_params.get("submission_id")
        try:
            submission_id = int(submission_id)
        except (TypeError, ValueError):
            return Response({"detail": "Valid submission_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        submission = (
            ProfilePhotoSubmission.objects.filter(id=submission_id, user=request.user)
            .exclude(photo="")
            .first()
        )
        if not submission:
            return Response({"detail": "Submission not found."}, status=status.HTTP_404_NOT_FOUND)

        if str(submission.status or "").lower() != "approved":
            return Response({"detail": "Only approved photos can be set as primary."}, status=status.HTTP_400_BAD_REQUEST)

        selected_url = _resolve_submission_photo_url(submission)
        if not selected_url:
            return Response({"detail": "Selected photo URL is unavailable."}, status=status.HTTP_400_BAD_REQUEST)

        profile = _get_user_profile(request.user, create_if_missing=True)
        if not profile:
            return Response({"detail": "Unable to set primary photo right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        profile.avatar_url = selected_url
        profile.save(update_fields=["avatar_url"])

        return Response(_build_photo_payload(detail_message="Primary photo updated."))

    if request.method == "DELETE":
        submission_id = request.data.get("submission_id") or request.query_params.get("submission_id")
        try:
            submission_id = int(submission_id)
        except (TypeError, ValueError):
            return Response({"detail": "Valid submission_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        submission = ProfilePhotoSubmission.objects.filter(id=submission_id, user=request.user).first()
        if not submission:
            return Response({"detail": "Submission not found."}, status=status.HTTP_404_NOT_FOUND)

        def _delete_submission_with_media(item):
            if not item:
                return
            if item.photo:
                photo_name = str(item.photo.name or "").strip()
                if photo_name and not is_remote_media_value(photo_name):
                    item.photo.delete(save=False)
            item.delete()

        # Remove the selected slot and clear stale pending queue entries so a previously queued
        # pending photo does not immediately reappear as Slot 2.
        _delete_submission_with_media(submission)

        pending_submissions = list(
            request.user.photo_submissions.filter(status="pending").exclude(id=submission_id).order_by("-created_at")
        )
        for item in pending_submissions:
            _delete_submission_with_media(item)

        return Response(_build_photo_payload(detail_message="Image deleted successfully."))

    serializer = ProfilePhotoUploadSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    compressed_photo = compress_image_file_for_profile_upload(serializer.validated_data["photo"])

    submission = ProfilePhotoSubmission.objects.create(
        user=request.user,
        photo=compressed_photo,
        status="pending",
    )

    response_detail = "Photo queued for admin review."
    local_photo_name = str(getattr(submission.photo, "name", "") or "").strip()

    try:
        cloudinary_url = _upload_profile_photo_to_cloudinary(submission.photo, user_id=request.user.id)
        if cloudinary_url:
            submission.photo = cloudinary_url
            submission.save(update_fields=["photo", "updated_at"])

            if local_photo_name and not is_remote_media_value(local_photo_name):
                try:
                    submission.photo.storage.delete(local_photo_name)
                except Exception:
                    pass
    except ValidationError as exc:
        logger.warning("Pending photo Cloudinary upload failed for user %s: %s", request.user.id, exc)
        response_detail = "Photo queued for admin review (preview may take longer to appear)."

    return Response(
        {
            "detail": response_detail,
            "submission": ProfilePhotoSubmissionSerializer(submission).data,
            "primary_submission_id": _get_primary_submission_id(request.user, [submission]),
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


def _serialize_admin_boost_submission(item: BoostPaymentSubmission):
    now = timezone.now()
    lifecycle_status = "ended"
    if item.status == "approved" and item.activated_at and item.expires_at:
        if item.activated_at <= now < item.expires_at:
            lifecycle_status = "active"
        elif now < item.activated_at:
            lifecycle_status = "scheduled"
    return {
        "id": item.id,
        "user_id": item.user_id,
        "username": item.user.username,
        "email": item.user.email,
        "payment_method": item.payment_method,
        "payment_method_label": item.get_payment_method_display(),
        "plan_key": item.plan_key,
        "plan_label": item.get_plan_key_display(),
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


def _serialize_admin_photo_submission(item: ProfilePhotoSubmission):
    return {
        "id": item.id,
        "user_id": item.user_id,
        "username": item.user.username,
        "status": item.status,
        "admin_note": item.admin_note,
        "photo_url": _resolve_submission_photo_url(item),
        "reviewed_by": item.reviewed_by.username if item.reviewed_by else None,
        "reviewed_at": item.reviewed_at.isoformat() if item.reviewed_at else None,
        "created_at": item.created_at.isoformat(),
    }


def _get_razorpay_credentials():
    key_id = str(getattr(settings, "RAZORPAY_KEY_ID", "") or "").strip()
    key_secret = str(getattr(settings, "RAZORPAY_KEY_SECRET", "") or "").strip()
    api_base = str(getattr(settings, "RAZORPAY_API_BASE", "https://api.razorpay.com/v1") or "").strip().rstrip("/")

    if not key_id or not key_secret:
        raise RazorpayConfigError("Razorpay is not configured on server.")

    return key_id, key_secret, api_base


def _razorpay_create_order(amount_paise: int, receipt: str, notes=None, currency="INR"):
    key_id, key_secret, api_base = _get_razorpay_credentials()
    normalized_amount = int(amount_paise)
    if normalized_amount < 100:
        raise ValueError("Minimum amount is 100 paise.")

    normalized_currency = str(currency or "INR").strip().upper() or "INR"
    payload = {
        "amount": normalized_amount,
        "currency": normalized_currency,
        "receipt": str(receipt or "hartsy-receipt")[:40],
        "payment_capture": 1,
    }
    if isinstance(notes, dict) and notes:
        payload["notes"] = notes

    body = json.dumps(payload).encode("utf-8")
    auth_token = base64.b64encode(f"{key_id}:{key_secret}".encode("utf-8")).decode("ascii")
    request_obj = urllib_request.Request(
        f"{api_base}/orders",
        data=body,
        method="POST",
        headers={
            "Authorization": f"Basic {auth_token}",
            "Content-Type": "application/json",
        },
    )

    try:
        with urllib_request.urlopen(request_obj, timeout=20) as response:
            raw = response.read().decode("utf-8")
    except urllib_error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="ignore") if hasattr(exc, "read") else ""
        status_code = int(getattr(exc, "code", 0) or 0)
        logger.warning("Razorpay order create failed: status=%s body=%s", status_code or "?", raw)
        if status_code in {401, 403}:
            raise RazorpayAuthError("Razorpay authentication failed.")
        raise RazorpayOrderError("Unable to create Razorpay order right now.")
    except Exception as exc:
        logger.warning("Razorpay order create exception: %s", exc)
        raise RazorpayOrderError("Unable to create Razorpay order right now.")

    try:
        parsed = json.loads(raw or "{}")
    except Exception:
        raise RazorpayOrderError("Invalid Razorpay response received.")

    order_id = str(parsed.get("id") or "").strip()
    if not order_id:
        raise RazorpayOrderError("Invalid Razorpay response received.")

    return parsed


def _razorpay_verify_signature(order_id: str, payment_id: str, signature: str):
    _key_id, key_secret, _api_base = _get_razorpay_credentials()
    message = f"{order_id}|{payment_id}".encode("utf-8")
    expected_signature = hmac.new(key_secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_signature, str(signature or "")):
        raise serializers.ValidationError("Invalid Razorpay signature.")


@api_view(["POST"])
def create_order_view(request):
    amount_raw = request.data.get("amount")
    currency = str(request.data.get("currency") or "INR").strip().upper() or "INR"
    receipt = str(request.data.get("receipt") or f"order_{request.user.id}_{timezone.now().strftime('%Y%m%d%H%M%S')}").strip()

    try:
        amount_paise = int(amount_raw)
    except (TypeError, ValueError):
        return Response({"detail": "amount must be an integer in paise."}, status=status.HTTP_400_BAD_REQUEST)

    if amount_paise < 100:
        return Response({"detail": "Minimum amount is 100 paise."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        order = _razorpay_create_order(
            amount_paise=amount_paise,
            receipt=receipt,
            notes={"source": "standard_checkout"},
            currency=currency,
        )
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except RazorpayAuthError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_401_UNAUTHORIZED)
    except (RazorpayConfigError, RazorpayOrderError):
        return Response({"detail": "Unable to create Razorpay order right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    return Response(
        {
            "order_id": order.get("id"),
            "amount": int(order.get("amount") or amount_paise),
            "currency": str(order.get("currency") or currency).upper(),
        }
    )


@api_view(["POST"])
def verify_payment_view(request):
    order_id = str(request.data.get("razorpay_order_id") or "").strip()
    payment_id = str(request.data.get("razorpay_payment_id") or "").strip()
    signature = str(request.data.get("razorpay_signature") or "").strip()

    if not order_id or not payment_id or not signature:
        return Response(
            {"detail": "razorpay_order_id, razorpay_payment_id and razorpay_signature are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        _razorpay_verify_signature(order_id, payment_id, signature)
    except serializers.ValidationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except RazorpayConfigError:
        return Response({"detail": "Razorpay is not configured on server."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    return Response({"success": True, "detail": "Payment signature verified."})


@api_view(["POST"])
def razorpay_order_create_view(request):
    payment_for = str(request.data.get("payment_for") or "").strip().lower()
    if payment_for not in {"premium", "boost"}:
        return Response({"detail": "payment_for must be 'premium' or 'boost'."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        if payment_for == "premium":
            billing_cycle = str(request.data.get("billing_cycle") or "monthly").strip().lower()
            if billing_cycle not in {"monthly", "annual"}:
                return Response({"detail": "Invalid billing cycle."}, status=status.HTTP_400_BAD_REQUEST)

            amount_inr = 129 if billing_cycle == "monthly" else 899
            receipt = f"premium_{request.user.id}_{timezone.now().strftime('%Y%m%d%H%M%S')}"
            order = _razorpay_create_order(
                amount_paise=amount_inr * 100,
                receipt=receipt,
                notes={"payment_for": "premium", "billing_cycle": billing_cycle},
            )
            return Response(
                {
                    "key_id": settings.RAZORPAY_KEY_ID,
                    "order_id": order.get("id"),
                    "amount": order.get("amount"),
                    "currency": order.get("currency", "INR"),
                    "payment_for": "premium",
                    "billing_cycle": billing_cycle,
                    "amount_inr": amount_inr,
                    "name": "Hartsy",
                    "image": f"{str(getattr(settings, 'FRONTEND_BASE_URL', 'https://www.hartsy.me')).rstrip('/')}/sitelogo.png",
                    "description": f"Hartsy Premium ({billing_cycle})",
                }
            )

        plan_key = str(request.data.get("plan_key") or "").strip().lower()
        if plan_key not in BoostPaymentSubmission.PLAN_AMOUNTS:
            return Response({"detail": "Invalid boost plan."}, status=status.HTTP_400_BAD_REQUEST)

        pending_submission = request.user.boost_payment_submissions.filter(status="pending").first()
        if pending_submission:
            return Response(
                {
                    "detail": "You already have a boost request pending review.",
                    "submission": BoostPaymentSubmissionSerializer(pending_submission).data,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        amount_inr = int(BoostPaymentSubmission.PLAN_AMOUNTS.get(plan_key, 0))
        receipt = f"boost_{request.user.id}_{timezone.now().strftime('%Y%m%d%H%M%S')}"
        order = _razorpay_create_order(
            amount_paise=amount_inr * 100,
            receipt=receipt,
            notes={"payment_for": "boost", "plan_key": plan_key},
        )
        return Response(
            {
                "key_id": settings.RAZORPAY_KEY_ID,
                "order_id": order.get("id"),
                "amount": order.get("amount"),
                "currency": order.get("currency", "INR"),
                "payment_for": "boost",
                "plan_key": plan_key,
                "amount_inr": amount_inr,
                "name": "Hartsy",
                "image": f"{str(getattr(settings, 'FRONTEND_BASE_URL', 'https://www.hartsy.me')).rstrip('/')}/sitelogo.png",
                "description": f"Hartsy Boost ({plan_key})",
            }
        )
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except RazorpayAuthError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_401_UNAUTHORIZED)
    except RazorpayConfigError:
        return Response({"detail": "Razorpay is not configured on server."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    except RazorpayOrderError:
        return Response({"detail": "Unable to create Razorpay order right now."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["POST"])
def razorpay_payment_verify_view(request):
    payment_for = str(request.data.get("payment_for") or "").strip().lower()
    order_id = str(request.data.get("razorpay_order_id") or "").strip()
    payment_id = str(request.data.get("razorpay_payment_id") or "").strip()
    signature = str(request.data.get("razorpay_signature") or "").strip()

    if payment_for not in {"premium", "boost"}:
        return Response({"detail": "payment_for must be 'premium' or 'boost'."}, status=status.HTTP_400_BAD_REQUEST)
    if not order_id or not payment_id or not signature:
        return Response({"detail": "razorpay_order_id, razorpay_payment_id and razorpay_signature are required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        _razorpay_verify_signature(order_id, payment_id, signature)

        if payment_for == "premium":
            billing_cycle = str(request.data.get("billing_cycle") or "monthly").strip().lower()
            if billing_cycle not in {"monthly", "annual"}:
                return Response({"detail": "Invalid billing cycle."}, status=status.HTTP_400_BAD_REQUEST)

            if PremiumPaymentSubmission.objects.filter(transaction_id__iexact=payment_id).exists():
                return Response({"detail": "This Razorpay payment is already submitted."}, status=status.HTTP_400_BAD_REQUEST)

            amount_inr = 129 if billing_cycle == "monthly" else 899
            submission = PremiumPaymentSubmission.objects.create(
                user=request.user,
                payment_method="razorpay",
                billing_cycle=billing_cycle,
                amount_inr=amount_inr,
                transaction_id=payment_id,
                status="pending",
            )
            # Razorpay verified payments are activated instantly for the best UX.
            submission.approve(request.user)
            submission.refresh_from_db(fields=["status", "reviewed_by", "reviewed_at", "activated_at", "expires_at"])
            return Response(
                {
                    "detail": "Payment successful. Your premium is now active.",
                    "submission": PremiumPaymentSubmissionSerializer(submission).data,
                    "is_premium_member": True,
                },
                status=status.HTTP_201_CREATED,
            )

        plan_key = str(request.data.get("plan_key") or "").strip().lower()
        if plan_key not in BoostPaymentSubmission.PLAN_AMOUNTS:
            return Response({"detail": "Invalid boost plan."}, status=status.HTTP_400_BAD_REQUEST)

        pending_submission = request.user.boost_payment_submissions.filter(status="pending").first()
        if pending_submission:
            return Response(
                {
                    "detail": "You already have a boost request pending review.",
                    "submission": BoostPaymentSubmissionSerializer(pending_submission).data,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if BoostPaymentSubmission.objects.filter(transaction_id__iexact=payment_id).exists():
            return Response({"detail": "This Razorpay payment is already submitted."}, status=status.HTTP_400_BAD_REQUEST)

        amount_inr = int(BoostPaymentSubmission.PLAN_AMOUNTS.get(plan_key, 0))
        submission = BoostPaymentSubmission.objects.create(
            user=request.user,
            payment_method="razorpay",
            plan_key=plan_key,
            amount_inr=amount_inr,
            transaction_id=payment_id,
            status="pending",
        )
        return Response(
            {
                "detail": "Payment captured. Wait for short time, we are verifying your boost payment.",
                "submission": BoostPaymentSubmissionSerializer(submission).data,
            },
            status=status.HTTP_201_CREATED,
        )
    except serializers.ValidationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except IntegrityError:
        return Response({"detail": "This Razorpay payment is already submitted."}, status=status.HTTP_400_BAD_REQUEST)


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

    billing_cycle = serializer.validated_data["billing_cycle"]
    amount_inr = 129 if billing_cycle == "monthly" else 899
    transaction_id = serializer.validated_data["transaction_id"]

    has_active_premium = _sync_user_premium_membership(request.user)
    if has_active_premium and request.user.premium_payment_submissions.filter(
        status="approved",
        transaction_id__iexact=transaction_id,
    ).exists():
        return Response(
            {"detail": "Already a premium member."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    pending_submission = request.user.premium_payment_submissions.filter(status="pending").first()
    if pending_submission:
        return Response(
            {
                "detail": "You already have a payment verification request pending review.",
                "submission": PremiumPaymentSubmissionSerializer(pending_submission).data,
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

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


@api_view(["GET", "POST"])
def boost_payment_submission_view(request):
    if request.method == "GET":
        now = timezone.now()
        pending_submission = request.user.boost_payment_submissions.filter(status="pending").order_by("-created_at").first()
        pending_payload = BoostPaymentSubmissionSerializer(pending_submission).data if pending_submission else None

        boost_submissions = request.user.boost_payment_submissions.order_by("-created_at")
        boosts_payload = []
        active_boost_payload = None
        for item in boost_submissions:
            item_payload = BoostPaymentSubmissionSerializer(item).data
            lifecycle_status = "ended"
            if item.status == "approved" and item.activated_at and item.expires_at:
                if item.activated_at <= now < item.expires_at:
                    lifecycle_status = "active"
                elif now < item.activated_at:
                    lifecycle_status = "scheduled"
            item_payload["lifecycle_status"] = lifecycle_status
            boosts_payload.append(item_payload)
            if lifecycle_status == "active" and active_boost_payload is None:
                active_boost_payload = item_payload

        return Response(
            {
                "submission": pending_payload,
                "boosts": boosts_payload,
                "active_boost": active_boost_payload,
            }
        )

    serializer = BoostPaymentSubmissionCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    plan_key = serializer.validated_data["plan_key"]
    amount_inr = int(BoostPaymentSubmission.PLAN_AMOUNTS.get(plan_key, 0))
    transaction_id = serializer.validated_data["transaction_id"]

    pending_submission = request.user.boost_payment_submissions.filter(status="pending").first()
    if pending_submission:
        return Response(
            {
                "detail": "You already have a boost request pending review.",
                "submission": BoostPaymentSubmissionSerializer(pending_submission).data,
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    if BoostPaymentSubmission.objects.filter(transaction_id__iexact=transaction_id).exists():
        return Response(
            {"detail": "This transaction ID is already submitted for boost verification."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        submission = BoostPaymentSubmission.objects.create(
            user=request.user,
            payment_method=serializer.validated_data["payment_method"],
            plan_key=plan_key,
            amount_inr=amount_inr,
            transaction_id=transaction_id,
            status="pending",
        )
    except IntegrityError:
        return Response(
            {"detail": "This transaction ID is already submitted for boost verification."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return Response(
        {
            "detail": "Wait for short time, we are verifying your boost payment.",
            "submission": BoostPaymentSubmissionSerializer(submission).data,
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
    total_earned = (
        submissions_qs.filter(status="approved").aggregate(total_earned=Sum("amount_inr")).get("total_earned")
        or 0
    )

    return Response(
        {
            "summary": {
                "total": submissions_qs.count(),
                "pending": submissions_qs.filter(status="pending").count(),
                "approved": submissions_qs.filter(status="approved").count(),
                "rejected": submissions_qs.filter(status="rejected").count(),
                "total_earned": int(total_earned),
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


@api_view(["GET"])
def admin_boost_submissions_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    limit_param = request.query_params.get("limit", "120")
    try:
        limit = int(limit_param)
    except (TypeError, ValueError):
        limit = 120
    limit = max(10, min(limit, 250))

    submissions_qs = BoostPaymentSubmission.objects.select_related("user", "reviewed_by").order_by("-created_at")
    submissions = list(submissions_qs[:limit])
    total_earned = (
        submissions_qs.filter(status="approved").aggregate(total_earned=Sum("amount_inr")).get("total_earned")
        or 0
    )

    return Response(
        {
            "summary": {
                "total": submissions_qs.count(),
                "pending": submissions_qs.filter(status="pending").count(),
                "approved": submissions_qs.filter(status="approved").count(),
                "rejected": submissions_qs.filter(status="rejected").count(),
                "total_earned": int(total_earned),
            },
            "submissions": [_serialize_admin_boost_submission(item) for item in submissions],
        }
    )


@api_view(["GET"])
def admin_photo_submissions_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    limit_param = request.query_params.get("limit", "120")
    try:
        limit = int(limit_param)
    except (TypeError, ValueError):
        limit = 120
    limit = max(10, min(limit, 250))

    submissions_qs = ProfilePhotoSubmission.objects.select_related("user", "reviewed_by").order_by("-created_at")
    submissions = list(submissions_qs[:limit])

    return Response(
        {
            "summary": {
                "total": submissions_qs.count(),
                "pending": submissions_qs.filter(status="pending").count(),
                "approved": submissions_qs.filter(status="approved").count(),
                "rejected": submissions_qs.filter(status="rejected").count(),
            },
            "submissions": [_serialize_admin_photo_submission(item) for item in submissions],
        }
    )


@api_view(["POST"])
def admin_photo_submission_action_view(request):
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
        ProfilePhotoSubmission.objects.select_related("user", "reviewed_by")
        .filter(id=submission_id)
        .first()
    )
    if not submission:
        return Response({"detail": "Submission not found."}, status=status.HTTP_404_NOT_FOUND)

    if submission.status != "pending":
        return Response({"detail": "Only pending submissions can be reviewed."}, status=status.HTTP_400_BAD_REQUEST)

    submission.admin_note = admin_note[:220]
    if action == "approve":
        try:
            submission.approve(request.user)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        detail = "Profile photo approved successfully."
    else:
        submission.reject(request.user)
        detail = "Profile photo rejected successfully."

    submission.refresh_from_db(fields=["photo", "status", "admin_note", "reviewed_at", "reviewed_by", "updated_at"])

    return Response(
        {
            "detail": detail,
            "submission": _serialize_admin_photo_submission(submission),
        }
    )


@api_view(["GET"])
def admin_users_overview_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    limit_param = request.query_params.get("limit", "300")
    try:
        limit = int(limit_param)
    except (TypeError, ValueError):
        limit = 300
    limit = max(25, min(limit, 1000))

    query_text = str(request.query_params.get("q", "")).strip()
    now = timezone.now()

    users_qs = User.objects.select_related("profile").annotate(
        has_active_premium=Exists(
            PremiumPaymentSubmission.objects.filter(
                user_id=OuterRef("pk"),
                status="approved",
                expires_at__gt=now,
            )
        ),
        has_active_boost=Exists(
            BoostPaymentSubmission.objects.filter(
                user_id=OuterRef("pk"),
                status="approved",
                expires_at__gt=now,
            )
        )
    )

    if query_text:
        users_qs = users_qs.filter(
            Q(username__icontains=query_text)
            | Q(email__icontains=query_text)
            | Q(profile__display_name__icontains=query_text)
            | Q(profile__city__icontains=query_text)
        )

    users_qs = users_qs.order_by("-date_joined", "-id")
    total = users_qs.count()
    users = list(users_qs[:limit])

    users_payload = []
    premium_count = 0
    active_boost_count = 0
    banned_count = 0

    for item in users:
        profile = _get_user_profile(item, create_if_missing=False)
        display_name = (getattr(profile, "display_name", "") or "").strip() or item.username
        city = (getattr(profile, "city", "") or "").strip()
        is_email_verified = bool(getattr(profile, "is_email_verified", False))
        is_premium_member = bool(getattr(item, "has_active_premium", False))
        is_boost_active = bool(getattr(item, "has_active_boost", False))
        active_ban_until = _get_active_ban_until(item)
        is_banned = bool(active_ban_until)

        if is_premium_member:
            premium_count += 1
        if is_boost_active:
            active_boost_count += 1
        if is_banned:
            banned_count += 1

        users_payload.append(
            {
                "id": item.id,
                "username": item.username,
                "name": display_name,
                "email": item.email,
                "city": city,
                "is_email_verified": is_email_verified,
                "is_premium_member": is_premium_member,
                "is_boost_active": is_boost_active,
                "is_banned": is_banned,
                "banned_until": active_ban_until.isoformat() if active_ban_until else None,
            }
        )

    return Response(
        {
            "summary": {
                "total": total,
                "loaded": len(users_payload),
                "premium_members": premium_count,
                "active_boost_members": active_boost_count,
                "banned_users": banned_count,
            },
            "users": users_payload,
        }
    )


@api_view(["POST"])
def admin_user_ban_action_view(request):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    user_id = request.data.get("user_id")
    action = str(request.data.get("action", "")).strip().lower()

    if user_id in (None, ""):
        return Response({"detail": "user_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    if action not in {"ban", "unban"}:
        return Response({"detail": "action must be either 'ban' or 'unban'."}, status=status.HTTP_400_BAD_REQUEST)

    target_user = User.objects.select_related("profile").filter(id=user_id).first()
    if not target_user:
        return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)

    if target_user.is_superuser:
        return Response({"detail": "Cannot ban a superuser account."}, status=status.HTTP_400_BAD_REQUEST)

    if target_user.id == request.user.id:
        return Response({"detail": "You cannot ban your own account."}, status=status.HTTP_400_BAD_REQUEST)

    target_profile = _get_user_profile(target_user, create_if_missing=True)
    if not target_profile:
        return Response({"detail": "Target user profile not found."}, status=status.HTTP_404_NOT_FOUND)

    if action == "ban":
        duration_raw = request.data.get("duration_minutes")
        try:
            duration_minutes = int(duration_raw)
        except (TypeError, ValueError):
            return Response({"detail": "duration_minutes must be a valid integer."}, status=status.HTTP_400_BAD_REQUEST)

        duration_minutes = max(1, min(duration_minutes, 60 * 24 * 365))
        target_profile.banned_until = timezone.now() + timedelta(minutes=duration_minutes)
        target_profile.ban_reason = "violating_hartsy_environment"
        target_profile.save(update_fields=["banned_until", "ban_reason"])
        detail = "User banned successfully."
    else:
        target_profile.banned_until = None
        target_profile.ban_reason = ""
        target_profile.save(update_fields=["banned_until", "ban_reason"])
        detail = "User unbanned successfully."

    active_ban_until = _get_active_ban_until(target_user)
    is_premium_member = _sync_user_premium_membership(target_user)
    has_active_boost = BoostPaymentSubmission.objects.filter(
        user=target_user,
        status="approved",
        expires_at__gt=timezone.now(),
    ).exists()

    return Response(
        {
            "detail": detail,
            "user": {
                "id": target_user.id,
                "username": target_user.username,
                "name": (target_profile.display_name or "").strip() or target_user.username,
                "email": target_user.email,
                "city": (target_profile.city or "").strip(),
                "is_email_verified": bool(target_profile.is_email_verified),
                "is_premium_member": bool(is_premium_member),
                "is_boost_active": bool(has_active_boost),
                "is_banned": bool(active_ban_until),
                "banned_until": active_ban_until.isoformat() if active_ban_until else None,
            },
        }
    )


@api_view(["POST"])
def admin_boost_submission_action_view(request):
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
        BoostPaymentSubmission.objects.select_related("user", "reviewed_by")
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
        detail = "Boost payment approved. Boost has been activated."
    else:
        submission.reject(request.user)
        detail = "Boost payment rejected."

    submission.refresh_from_db(fields=["status", "admin_note", "reviewed_at", "reviewed_by", "activated_at", "expires_at"])

    return Response(
        {
            "detail": detail,
            "submission": _serialize_admin_boost_submission(submission),
        }
    )


@api_view(["POST"])
def admin_boost_submission_reply_view(request):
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

    submission = BoostPaymentSubmission.objects.select_related("user").filter(id=submission_id).first()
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
