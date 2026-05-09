from datetime import timedelta

from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone


def default_reveal_at():
    return timezone.now() + timedelta(hours=24)


class SwipeAction(models.TextChoices):
    RIGHT = "RIGHT", "Like"
    LEFT = "LEFT", "Pass"


class ReportReason(models.TextChoices):
    FAKE_PROFILE = "FAKE_PROFILE", "Fake profile"
    ABUSE = "ABUSE", "Abuse / bad behavior"
    INAPPROPRIATE_PHOTOS = "INAPPROPRIATE_PHOTOS", "Inappropriate photos"
    SCAM = "SCAM", "Scam / fraud"
    OTHER = "OTHER", "Other"


class Swipe(models.Model):
    from_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="swipes_sent")
    to_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="swipes_received")
    action = models.CharField(max_length=5, choices=SwipeAction.choices)
    hide_until = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["from_user", "to_user"], name="unique_swipe_pair"),
        ]


class Match(models.Model):
    user_one = models.ForeignKey(User, on_delete=models.CASCADE, related_name="matches_as_one")
    user_two = models.ForeignKey(User, on_delete=models.CASCADE, related_name="matches_as_two")
    matched_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user_one", "user_two"], name="unique_match_pair"),
        ]


class UserReport(models.Model):
    reporter = models.ForeignKey(User, on_delete=models.CASCADE, related_name="reports_filed")
    reported_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="reports_received")
    reason = models.CharField(max_length=32, choices=ReportReason.choices)
    other_text = models.CharField(max_length=150, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "User report"
        verbose_name_plural = "User reports"
        indexes = [
            models.Index(fields=["reporter", "reported_user", "created_at"], name="reporter_target_created_idx"),
        ]


class ProfileView(models.Model):
    viewer = models.ForeignKey(User, on_delete=models.CASCADE, related_name="profile_views_made")
    viewed_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="profile_views_received")
    viewed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-viewed_at"]
        constraints = [
            models.UniqueConstraint(fields=["viewer", "viewed_user"], name="unique_profile_view"),
        ]
        indexes = [
            models.Index(fields=["viewed_user", "viewed_at"], name="viewed_user_viewed_at_idx"),
        ]


class BlindDateRoom(models.Model):
    match = models.OneToOneField(Match, on_delete=models.CASCADE, related_name="blind_room")
    reveal_at = models.DateTimeField(default=default_reveal_at)

    @property
    def is_revealed(self) -> bool:
        return timezone.now() >= self.reveal_at
