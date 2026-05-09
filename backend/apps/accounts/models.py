import io
import os
import re
from urllib.parse import urlparse
from uuid import uuid4

from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.utils import timezone
from datetime import timedelta

import cloudinary
import cloudinary.uploader
from PIL import Image, ImageOps


MAX_PROFILE_PHOTO_BYTES = 50 * 1024
CLOUDINARY_URL_PREFIXES = ("http://", "https://")


def is_remote_media_value(value: str) -> bool:
    return str(value or "").strip().lower().startswith(CLOUDINARY_URL_PREFIXES)


def _build_cloudinary_public_id(user_id: int) -> str:
    timestamp = timezone.now().strftime("%Y%m%d%H%M%S")
    return f"user_{user_id}_{timestamp}_{uuid4().hex[:8]}"


def _upload_profile_photo_to_cloudinary(photo_field, user_id: int) -> str:
    cloud_name = str(os.getenv("CLOUDINARY_CLOUD_NAME", "")).strip()
    api_key = str(os.getenv("CLOUDINARY_API_KEY", "")).strip()
    api_secret = str(os.getenv("CLOUDINARY_API_SECRET", "")).strip()
    folder = str(os.getenv("CLOUDINARY_APPROVED_PROFILE_FOLDER", "hartsy/approved_profiles")).strip()

    if not cloud_name or not api_key or not api_secret:
        raise ValidationError("Cloudinary credentials are missing in environment variables.")

    if not photo_field:
        raise ValidationError("Photo file is missing and cannot be uploaded.")

    cloudinary.config(cloud_name=cloud_name, api_key=api_key, api_secret=api_secret, secure=True)

    try:
        photo_field.open("rb")
    except Exception as exc:
        raise ValidationError("Unable to open image for Cloudinary upload.") from exc

    try:
        upload_result = cloudinary.uploader.upload(
            photo_field.file,
            resource_type="image",
            folder=folder,
            public_id=_build_cloudinary_public_id(user_id),
            overwrite=True,
        )
    except Exception as exc:
        raise ValidationError("Cloudinary upload failed. Please try approving again.") from exc
    finally:
        try:
            photo_field.close()
        except Exception:
            pass

    secure_url = str(upload_result.get("secure_url") or "").strip()
    if not secure_url:
        raise ValidationError("Cloudinary upload completed without a secure URL.")

    return secure_url


def _extract_cloudinary_public_id_from_url(url: str) -> str:
    raw_url = str(url or "").strip()
    if not raw_url:
        return ""

    try:
        parsed = urlparse(raw_url)
    except Exception:
        return ""

    path = str(parsed.path or "")
    if "/upload/" not in path:
        return ""

    trailing = path.split("/upload/", 1)[1].strip("/")
    if not trailing:
        return ""

    parts = [part for part in trailing.split("/") if part]
    if not parts:
        return ""

    start_index = 0
    for index, part in enumerate(parts):
        if re.fullmatch(r"v\d+", part):
            start_index = index + 1
            break

    resource_parts = parts[start_index:] if start_index < len(parts) else parts
    if not resource_parts:
        return ""

    resource_path = "/".join(resource_parts)
    public_id, _extension = os.path.splitext(resource_path)
    return public_id.strip("/")


def _delete_cloudinary_asset_by_url(url: str) -> bool:
    public_id = _extract_cloudinary_public_id_from_url(url)
    if not public_id:
        return False

    cloud_name = str(os.getenv("CLOUDINARY_CLOUD_NAME", "")).strip()
    api_key = str(os.getenv("CLOUDINARY_API_KEY", "")).strip()
    api_secret = str(os.getenv("CLOUDINARY_API_SECRET", "")).strip()
    if not cloud_name or not api_key or not api_secret:
        return False

    cloudinary.config(cloud_name=cloud_name, api_key=api_key, api_secret=api_secret, secure=True)
    try:
        result = cloudinary.uploader.destroy(public_id, resource_type="image", invalidate=True)
    except Exception:
        return False

    return str(result.get("result") or "").lower() in {"ok", "not found"}


def compress_image_file_for_profile_upload(uploaded_file, target_max_bytes=MAX_PROFILE_PHOTO_BYTES):
    if not uploaded_file:
        return uploaded_file

    try:
        uploaded_file.seek(0)
        image = Image.open(uploaded_file)
        image = ImageOps.exif_transpose(image)
    except Exception:
        return uploaded_file

    if image.mode not in ("RGB", "L"):
        image = image.convert("RGB")
    elif image.mode == "L":
        image = image.convert("RGB")

    base_name = os.path.splitext(os.path.basename(getattr(uploaded_file, "name", "profile-photo") or "profile-photo"))[0]
    output_name = f"{base_name}.jpg"

    min_quality = 30
    quality = 88
    max_dimension = max(image.size)

    if max_dimension > 1280:
        ratio = 1280 / float(max_dimension)
        new_size = (max(1, int(image.width * ratio)), max(1, int(image.height * ratio)))
        image = image.resize(new_size, Image.Resampling.LANCZOS)

    best_bytes = None
    best_payload = None
    working = image

    for _ in range(8):
        for attempt_quality in (quality, 80, 72, 64, 56, 48, 40, min_quality):
            buffer = io.BytesIO()
            working.save(buffer, format="JPEG", quality=attempt_quality, optimize=True, progressive=True)
            payload = buffer.getvalue()

            if best_bytes is None or len(payload) < best_bytes:
                best_bytes = len(payload)
                best_payload = payload

            if len(payload) <= target_max_bytes:
                return ContentFile(payload, name=output_name)

        next_width = max(320, int(working.width * 0.85))
        next_height = max(320, int(working.height * 0.85))
        if next_width == working.width and next_height == working.height:
            break
        working = working.resize((next_width, next_height), Image.Resampling.LANCZOS)

    if best_payload is not None:
        return ContentFile(best_payload, name=output_name)

    return uploaded_file


class UserProfile(models.Model):
    GENDER_CHOICES = (
        ("male", "Male"),
        ("female", "Female"),
        ("other", "Other"),
    )

    LOOKING_FOR_CHOICES = (
        ("male", "Male"),
        ("female", "Female"),
        ("everyone", "Everyone"),
    )

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    display_name = models.CharField(max_length=30)
    gender = models.CharField(max_length=10, choices=GENDER_CHOICES, blank=True)
    looking_for = models.CharField(max_length=10, choices=LOOKING_FOR_CHOICES, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    bio = models.TextField(blank=True)
    avatar_url = models.URLField(blank=True)
    city = models.CharField(max_length=120, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    interests = models.JSONField(default=list)
    height = models.CharField(max_length=60, blank=True)
    hair_color = models.CharField(max_length=60, blank=True)
    weight = models.CharField(max_length=60, blank=True)
    smoke = models.CharField(max_length=40, blank=True)
    body_type = models.CharField(max_length=60, blank=True)
    drugs = models.CharField(max_length=60, blank=True)
    marital_status = models.CharField(max_length=60, blank=True)
    drink = models.CharField(max_length=40, blank=True)
    children = models.CharField(max_length=60, blank=True)
    relation_type = models.CharField(max_length=60, blank=True)
    religion = models.CharField(max_length=80, blank=True)
    ethnicity = models.CharField(max_length=80, blank=True)
    self_description = models.TextField(blank=True)
    username_change_count = models.PositiveIntegerField(default=0)
    username_last_changed_at = models.DateTimeField(null=True, blank=True)
    vibe_music = models.JSONField(default=list)
    vibe_movies = models.JSONField(default=list)
    vibe_code_style = models.JSONField(default=list)
    is_email_verified = models.BooleanField(default=False)
    is_premium_member = models.BooleanField(default=False)
    banned_until = models.DateTimeField(null=True, blank=True)
    ban_reason = models.CharField(max_length=220, blank=True)
    is_ghost_mode = models.BooleanField(default=False)
    is_online_now = models.BooleanField(default=False)
    last_active_at = models.DateTimeField(null=True, blank=True)
    is_profile_setup_complete = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.user.username} profile"


class OTPCode(models.Model):
    CHANNEL_CHOICES = (
        ("email", "Email"),
        ("mobile", "Mobile"),
    )

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="otp_codes")
    channel = models.CharField(max_length=10, choices=CHANNEL_CHOICES)
    destination = models.CharField(max_length=255)
    code = models.CharField(max_length=6)
    is_used = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def is_expired(self) -> bool:
        return timezone.now() > self.expires_at


class UserNotification(models.Model):
    LEVEL_CHOICES = (
        ("success", "Success"),
        ("error", "Error"),
        ("info", "Info"),
    )

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notifications")
    message = models.TextField()
    level = models.CharField(max_length=12, choices=LEVEL_CHOICES, default="info")
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"Notification for {self.user.username} ({self.level})"


class ProfilePhotoSubmission(models.Model):
    STATUS_CHOICES = (
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    )

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="photo_submissions")
    photo = models.FileField(upload_to="profile_submissions/%Y/%m/", max_length=500)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="pending")
    reviewed_by = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_photo_submissions",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    admin_note = models.CharField(max_length=220, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.user.username} photo ({self.status})"

    def approve(self, reviewer: User):
        existing_photo_value = str(getattr(self.photo, "name", "") or "").strip()
        cloudinary_url = ""

        if is_remote_media_value(existing_photo_value):
            cloudinary_url = existing_photo_value
            previous_local_photo_name = ""
        else:
            compressed = compress_image_file_for_profile_upload(self.photo, target_max_bytes=MAX_PROFILE_PHOTO_BYTES)
            if compressed:
                self.photo.save(compressed.name, compressed, save=False)

            previous_local_photo_name = str(self.photo.name or "").strip()
            cloudinary_url = _upload_profile_photo_to_cloudinary(self.photo, user_id=self.user_id)
            self.photo = cloudinary_url

        self.status = "approved"
        self.reviewed_by = reviewer
        self.reviewed_at = timezone.now()
        self.save(update_fields=["photo", "status", "reviewed_by", "reviewed_at", "admin_note", "updated_at"])

        if previous_local_photo_name and not is_remote_media_value(previous_local_photo_name):
            try:
                self.photo.storage.delete(previous_local_photo_name)
            except Exception:
                # Keep approval successful even if local cleanup fails.
                pass

        profile = getattr(self.user, "profile", None)
        if profile and cloudinary_url:
            profile.avatar_url = cloudinary_url
            profile.save(update_fields=["avatar_url"])

        UserNotification.objects.create(
            user=self.user,
            level="success",
            message="Congratulations, Your uploaded profile image has been accepted! Keep using Hartsy",
        )

    def reject(self, reviewer: User):
        self.status = "rejected"
        self.reviewed_by = reviewer
        self.reviewed_at = timezone.now()
        self.admin_note = "Please upload a clear face photo and re-upload for review."
        self.save(update_fields=["status", "reviewed_by", "reviewed_at", "updated_at"])

        UserNotification.objects.create(
            user=self.user,
            level="error",
            message=(
                "Your uploaded profile image was rejected by our team as it does not meet policy. "
                "Please re-upload a clear face photo."
            ),
        )


@receiver(post_delete, sender=ProfilePhotoSubmission)
def cleanup_profile_submission_cloudinary_asset(sender, instance: ProfilePhotoSubmission, **_kwargs):
    # Ensure Cloudinary asset is removed no matter where deletion is triggered (API/admin/shell/cascade).
    photo_value = str(getattr(instance.photo, "name", "") or "").strip()
    if not is_remote_media_value(photo_value):
        return
    _delete_cloudinary_asset_by_url(photo_value)


class PremiumPaymentSubmission(models.Model):
    STATUS_CHOICES = (
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    )

    PAYMENT_METHOD_CHOICES = (
        ("payu", "PayU"),
        ("paypal", "PayPal"),
        ("razorpay", "Razorpay"),
    )

    BILLING_CYCLE_CHOICES = (
        ("monthly", "Monthly"),
        ("annual", "Annual"),
    )

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="premium_payment_submissions")
    payment_method = models.CharField(max_length=16, choices=PAYMENT_METHOD_CHOICES)
    billing_cycle = models.CharField(max_length=16, choices=BILLING_CYCLE_CHOICES, default="monthly")
    amount_inr = models.PositiveIntegerField()
    transaction_id = models.CharField(max_length=80, unique=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="pending")
    reviewed_by = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_premium_payment_submissions",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    activated_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    admin_note = models.CharField(max_length=220, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.user.username} premium payment ({self.status})"

    def approve(self, reviewer: User):
        now = timezone.now()
        active_submission = (
            PremiumPaymentSubmission.objects.filter(
                user=self.user,
                status="approved",
                expires_at__gt=now,
            )
            .exclude(pk=self.pk)
            .order_by("-expires_at")
            .first()
        )
        had_active_subscription = bool(active_submission)
        activation_start = active_submission.expires_at if active_submission and active_submission.expires_at else now
        duration_days = 365 if self.billing_cycle == "annual" else 30
        expires_at = activation_start + timedelta(days=duration_days)

        self.status = "approved"
        self.reviewed_by = reviewer
        self.reviewed_at = now
        self.activated_at = activation_start
        self.expires_at = expires_at
        self.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "activated_at",
                "expires_at",
                "admin_note",
                "updated_at",
            ]
        )

        profile = getattr(self.user, "profile", None)
        if profile and not profile.is_premium_member:
            profile.is_premium_member = True
            profile.save(update_fields=["is_premium_member"])

        if had_active_subscription:
            notification_message = (
                "Your Hartsy premium has been extended from "
                f"{activation_start.strftime('%d %b %Y')} to {expires_at.strftime('%d %b %Y')}."
            )
        else:
            notification_message = (
                "Your Hartsy premium has been activated from "
                f"{activation_start.strftime('%d %b %Y')} to {expires_at.strftime('%d %b %Y')}."
            )

        UserNotification.objects.create(
            user=self.user,
            level="success",
            message=notification_message,
        )

    def reject(self, reviewer: User):
        self.status = "rejected"
        self.reviewed_by = reviewer
        self.reviewed_at = timezone.now()
        self.activated_at = None
        self.expires_at = None
        self.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "activated_at",
                "expires_at",
                "admin_note",
                "updated_at",
            ]
        )

        UserNotification.objects.create(
            user=self.user,
            level="error",
            message="Your premium payment request was rejected. Please re-check transaction details and submit again.",
        )


class BoostPaymentSubmission(models.Model):
    STATUS_CHOICES = (
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    )

    PAYMENT_METHOD_CHOICES = (
        ("payu", "PayU"),
        ("paypal", "PayPal"),
        ("razorpay", "Razorpay"),
    )

    PLAN_CHOICES = (
        ("starter", "Starter"),
        ("popular", "Popular"),
        ("power", "Power Boost"),
        ("elite", "Elite"),
    )

    PLAN_AMOUNTS = {
        "starter": 39,
        "popular": 99,
        "power": 199,
        "elite": 399,
    }

    PLAN_DURATIONS = {
        "starter": timedelta(minutes=30),
        "popular": timedelta(minutes=90),
        "power": timedelta(hours=1),
        "elite": timedelta(hours=24),
    }

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="boost_payment_submissions")
    payment_method = models.CharField(max_length=16, choices=PAYMENT_METHOD_CHOICES)
    plan_key = models.CharField(max_length=16, choices=PLAN_CHOICES)
    amount_inr = models.PositiveIntegerField()
    transaction_id = models.CharField(max_length=80, unique=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="pending")
    reviewed_by = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_boost_payment_submissions",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    activated_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    admin_note = models.CharField(max_length=220, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.user.username} boost payment ({self.status})"

    def approve(self, reviewer: User):
        now = timezone.now()
        active_submission = (
            BoostPaymentSubmission.objects.filter(
                user=self.user,
                status="approved",
                expires_at__gt=now,
            )
            .exclude(pk=self.pk)
            .order_by("-expires_at")
            .first()
        )
        activation_start = active_submission.expires_at if active_submission and active_submission.expires_at else now
        duration = self.PLAN_DURATIONS.get(self.plan_key, timedelta(minutes=30))
        expires_at = activation_start + duration

        self.status = "approved"
        self.reviewed_by = reviewer
        self.reviewed_at = now
        self.activated_at = activation_start
        self.expires_at = expires_at
        self.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "activated_at",
                "expires_at",
                "admin_note",
                "updated_at",
            ]
        )

        start_text = activation_start.strftime("%d %b %Y, %I:%M %p")
        end_text = expires_at.strftime("%d %b %Y, %I:%M %p")
        UserNotification.objects.create(
            user=self.user,
            level="success",
            message=f"Your boost has been active from {start_text} to {end_text}.",
        )

    def reject(self, reviewer: User):
        self.status = "rejected"
        self.reviewed_by = reviewer
        self.reviewed_at = timezone.now()
        self.activated_at = None
        self.expires_at = None
        self.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "activated_at",
                "expires_at",
                "admin_note",
                "updated_at",
            ]
        )

        UserNotification.objects.create(
            user=self.user,
            level="error",
            message="Your boost payment request was rejected. Please verify your transaction and submit again.",
        )
