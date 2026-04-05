from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone
from datetime import timedelta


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
    photo = models.FileField(upload_to="profile_submissions/%Y/%m/")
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
        self.status = "approved"
        self.reviewed_by = reviewer
        self.reviewed_at = timezone.now()
        self.save(update_fields=["status", "reviewed_by", "reviewed_at", "admin_note", "updated_at"])

        profile = getattr(self.user, "profile", None)
        if profile and self.photo:
            profile.avatar_url = self.photo.url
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


class PremiumPaymentSubmission(models.Model):
    STATUS_CHOICES = (
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    )

    PAYMENT_METHOD_CHOICES = (
        ("gpay", "GPay"),
        ("paypal", "PayPal"),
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

        UserNotification.objects.create(
            user=self.user,
            level="success",
            message=(
                "Your premium membership is active from "
                f"{activation_start.strftime('%d %b %Y')} till {expires_at.strftime('%d %b %Y')}."
            ),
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
