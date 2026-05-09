import re
from datetime import date

from django.contrib.auth.models import User
from django.db import IntegrityError
from rest_framework import serializers

from .models import (
    BoostPaymentSubmission,
    OTPCode,
    PremiumPaymentSubmission,
    ProfilePhotoSubmission,
    UserProfile,
    is_remote_media_value,
)


RESERVED_USERNAMES = {
    "admin",
    "support",
    "hartsy",
    "official",
    "root",
    "verify",
    "moderator",
}

BLACKLISTED_USERNAME_WORDS = {
    "fuck",
    "shit",
    "bitch",
    "asshole",
    "nude",
    "porn",
}

GMAIL_EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+-]+@gmail\.com$")
DEFAULT_INTEREST_OPTIONS = {"music", "movies", "coding", "travel", "fitness", "books"}
MAX_PRIMARY_INTERESTS = 3
MAX_CUSTOM_INTERESTS = 2
MAX_TOTAL_INTERESTS = 5


def validate_username_rules(value: str) -> str:
    username_value = value.strip().lower()

    if len(username_value) < 3:
        raise serializers.ValidationError("Username must be at least 3 characters.")

    if len(username_value) > 20:
        raise serializers.ValidationError("Username cannot be longer than 20 characters.")

    if not re.fullmatch(r"[a-z0-9._]+", username_value):
        raise serializers.ValidationError(
            "Username can contain only lowercase letters, numbers, underscore, and period."
        )

    if ".." in username_value:
        raise serializers.ValidationError("Username cannot contain consecutive periods.")

    if username_value.endswith("."):
        raise serializers.ValidationError("Username cannot end with a period.")

    if username_value in RESERVED_USERNAMES:
        raise serializers.ValidationError("This username is reserved.")

    if any(bad_word in username_value for bad_word in BLACKLISTED_USERNAME_WORDS):
        raise serializers.ValidationError("This username is not allowed.")

    return username_value


class UserProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProfile
        fields = [
            "display_name",
            "gender",
            "looking_for",
            "date_of_birth",
            "bio",
            "avatar_url",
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
            "vibe_music",
            "vibe_movies",
            "vibe_code_style",
            "is_email_verified",
            "is_ghost_mode",
            "is_profile_setup_complete",
        ]


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(min_length=3, max_length=20)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    display_name = serializers.CharField(max_length=30)

    def validate_username(self, value):
        username_value = validate_username_rules(value)

        if User.objects.filter(username__iexact=username_value).exists():
            raise serializers.ValidationError("Username already taken.")

        return username_value

    def validate_email(self, value):
        email_value = value.strip().lower()
        if not GMAIL_EMAIL_REGEX.fullmatch(email_value):
            raise serializers.ValidationError("Please enter a valid Gmail address (example@gmail.com).")
        if User.objects.filter(email__iexact=email_value).exists():
            raise serializers.ValidationError("Email already registered. Login or try with different email.")
        return email_value

    def create(self, validated_data):
        try:
            user = User.objects.create_user(
                username=validated_data["username"],
                email=validated_data["email"],
                password=validated_data["password"],
            )
        except IntegrityError as exc:
            # If a duplicate slips through due to concurrent requests, return a friendly API error.
            error_text = str(exc).lower()
            if "email" in error_text:
                raise serializers.ValidationError({
                    "email": ["Email already registered. Login or try with different email."]
                })
            raise serializers.ValidationError({
                "username": ["Username already taken."]
            })
        UserProfile.objects.create(user=user, display_name=validated_data["display_name"])
        return user


class OTPRequestSerializer(serializers.Serializer):
    channel = serializers.ChoiceField(choices=OTPCode.CHANNEL_CHOICES)
    destination = serializers.CharField(max_length=255)


class OTPVerifySerializer(serializers.Serializer):
    channel = serializers.ChoiceField(choices=OTPCode.CHANNEL_CHOICES)
    destination = serializers.CharField(max_length=255)
    code = serializers.CharField(max_length=6)


class PasswordForgotSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        email_value = value.strip().lower()
        if not GMAIL_EMAIL_REGEX.fullmatch(email_value):
            raise serializers.ValidationError("Please enter a valid Gmail address (example@gmail.com).")
        return email_value


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(min_length=8, max_length=128)


class ContactSupportSerializer(serializers.Serializer):
    # New Contact Us form payload (frontend):
    # hartsy_name, hartsy_email, message
    hartsy_name = serializers.CharField(max_length=60, required=False, allow_blank=True, trim_whitespace=True)
    hartsy_email = serializers.EmailField(required=False, allow_blank=True)
    message = serializers.CharField(max_length=1200, required=False, allow_blank=True, trim_whitespace=True)

    # Backward-compatible fields used by older clients.
    title = serializers.CharField(max_length=60, required=False, allow_blank=True, trim_whitespace=True)
    description = serializers.CharField(max_length=1200, required=False, allow_blank=True, trim_whitespace=True)

    def validate(self, attrs):
        hartsy_name = str(attrs.get("hartsy_name", "")).strip()
        hartsy_email = str(attrs.get("hartsy_email", "")).strip().lower()
        message = str(attrs.get("message", "")).strip()

        # Prefer new payload if any new key is present.
        if hartsy_name or hartsy_email or message:
            if not hartsy_name:
                raise serializers.ValidationError({"hartsy_name": "Your Hartsy name is required."})
            if not hartsy_email:
                raise serializers.ValidationError({"hartsy_email": "Hartsy email is required."})
            if not message:
                raise serializers.ValidationError({"message": "Message is required."})
            if len(message) < 8:
                raise serializers.ValidationError({"message": "Message must be at least 8 characters."})

            attrs["hartsy_name"] = hartsy_name
            attrs["hartsy_email"] = hartsy_email
            attrs["message"] = message
            attrs["title"] = hartsy_name
            attrs["description"] = message
            return attrs

        # Fallback for older payload.
        title = str(attrs.get("title", "")).strip()
        description = str(attrs.get("description", "")).strip()

        if not title:
            raise serializers.ValidationError({"title": "Title is required."})
        if not description:
            raise serializers.ValidationError({"description": "Description is required."})

        attrs["title"] = title
        attrs["description"] = description
        attrs["hartsy_name"] = title
        attrs["hartsy_email"] = ""
        attrs["message"] = description
        return attrs


class ProfileSetupSerializer(serializers.Serializer):
    username = serializers.CharField(min_length=3, max_length=20)
    password = serializers.CharField(write_only=True)
    gender = serializers.ChoiceField(choices=["male", "female", "other"])
    looking_for = serializers.ChoiceField(choices=["male", "female", "everyone"])
    date_of_birth = serializers.DateField()
    city = serializers.CharField(max_length=120, required=False, allow_blank=True)
    latitude = serializers.FloatField(required=False, allow_null=True)
    longitude = serializers.FloatField(required=False, allow_null=True)
    interests = serializers.ListField(child=serializers.CharField(max_length=12), min_length=1)
    height = serializers.CharField(max_length=60, required=False, allow_blank=True)
    hair_color = serializers.CharField(max_length=60, required=False, allow_blank=True)
    weight = serializers.CharField(max_length=60, required=False, allow_blank=True)
    smoke = serializers.CharField(max_length=40, required=False, allow_blank=True)
    body_type = serializers.CharField(max_length=60, required=False, allow_blank=True)
    drugs = serializers.CharField(max_length=60, required=False, allow_blank=True)
    marital_status = serializers.CharField(max_length=60, required=False, allow_blank=True)
    drink = serializers.CharField(max_length=40, required=False, allow_blank=True)
    children = serializers.CharField(max_length=60, required=False, allow_blank=True)
    relation_type = serializers.CharField(max_length=60, required=False, allow_blank=True)
    religion = serializers.CharField(max_length=80, required=False, allow_blank=True)
    ethnicity = serializers.CharField(max_length=80, required=False, allow_blank=True)
    self_description = serializers.CharField(max_length=260, required=False, allow_blank=True)

    def validate_username(self, value):
        return value.strip().lower()

    def validate_date_of_birth(self, value):
        today = date.today()
        age = today.year - value.year - ((today.month, today.day) < (value.month, value.day))
        if age < 18:
            raise serializers.ValidationError("You must be at least 18 years old to use Hartsy.")
        return value

    def validate_interests(self, value):
        normalized = []
        for item in value:
            clean = str(item).strip().lower()
            if clean and clean not in normalized:
                normalized.append(clean)

        if not normalized:
            raise serializers.ValidationError("Select at least one interest.")

        primary_interests = [item for item in normalized if item in DEFAULT_INTEREST_OPTIONS]
        if len(primary_interests) > MAX_PRIMARY_INTERESTS:
            raise serializers.ValidationError("Only 3 interests are allowed from the top section.")

        custom_interests = [item for item in normalized if item not in DEFAULT_INTEREST_OPTIONS]
        if len(custom_interests) > MAX_CUSTOM_INTERESTS:
            raise serializers.ValidationError("Only 2 custom interests are allowed.")

        if any(len(item) > 12 for item in custom_interests):
            raise serializers.ValidationError("Each custom interest must be 12 characters or less.")

        if len(normalized) > MAX_TOTAL_INTERESTS:
            raise serializers.ValidationError("You can select a maximum of 5 interests in total.")

        return normalized


class ProfilePhotoUploadSerializer(serializers.Serializer):
    photo = serializers.FileField()

    def validate_photo(self, value):
        content_type = str(getattr(value, "content_type", "")).lower()
        if not content_type.startswith("image/"):
            raise serializers.ValidationError("Only image files are allowed.")

        max_size = 8 * 1024 * 1024
        if value.size > max_size:
            raise serializers.ValidationError("Image size should be 8MB or less.")

        return value


class ProfilePhotoSubmissionSerializer(serializers.ModelSerializer):
    photo = serializers.SerializerMethodField()

    def get_photo(self, obj):
        raw_name = str(getattr(obj.photo, "name", "") or "").strip()
        if not raw_name:
            return ""
        if is_remote_media_value(raw_name):
            return raw_name
        try:
            return str(obj.photo.url or "").strip()
        except Exception:
            return raw_name

    class Meta:
        model = ProfilePhotoSubmission
        fields = [
            "id",
            "photo",
            "status",
            "admin_note",
            "reviewed_at",
            "created_at",
        ]


class PremiumPaymentSubmissionCreateSerializer(serializers.Serializer):
    payment_method = serializers.ChoiceField(choices=PremiumPaymentSubmission.PAYMENT_METHOD_CHOICES)
    billing_cycle = serializers.ChoiceField(choices=PremiumPaymentSubmission.BILLING_CYCLE_CHOICES, default="monthly")
    transaction_id = serializers.CharField(max_length=80)

    def validate_transaction_id(self, value):
        normalized = re.sub(r"\s+", "", str(value or "").strip()).upper()
        if len(normalized) < 6:
            raise serializers.ValidationError("Transaction ID must be at least 6 characters.")
        if not re.fullmatch(r"[A-Z0-9._\-]+", normalized):
            raise serializers.ValidationError("Use only letters, numbers, dot, dash, or underscore in transaction ID.")
        return normalized


class PremiumPaymentSubmissionSerializer(serializers.ModelSerializer):
    payment_method_label = serializers.CharField(source="get_payment_method_display", read_only=True)
    billing_cycle_label = serializers.CharField(source="get_billing_cycle_display", read_only=True)

    class Meta:
        model = PremiumPaymentSubmission
        fields = [
            "id",
            "payment_method",
            "payment_method_label",
            "billing_cycle",
            "billing_cycle_label",
            "amount_inr",
            "transaction_id",
            "status",
            "admin_note",
            "reviewed_at",
            "activated_at",
            "expires_at",
            "created_at",
            "updated_at",
        ]


class BoostPaymentSubmissionCreateSerializer(serializers.Serializer):
    payment_method = serializers.ChoiceField(choices=BoostPaymentSubmission.PAYMENT_METHOD_CHOICES)
    plan_key = serializers.ChoiceField(choices=BoostPaymentSubmission.PLAN_CHOICES)
    transaction_id = serializers.CharField(max_length=80)

    def validate_transaction_id(self, value):
        normalized = re.sub(r"\s+", "", str(value or "").strip()).upper()
        if len(normalized) < 6:
            raise serializers.ValidationError("Transaction ID must be at least 6 characters.")
        if not re.fullmatch(r"[A-Z0-9._\-]+", normalized):
            raise serializers.ValidationError("Use only letters, numbers, dot, dash, or underscore in transaction ID.")
        return normalized


class BoostPaymentSubmissionSerializer(serializers.ModelSerializer):
    payment_method_label = serializers.CharField(source="get_payment_method_display", read_only=True)
    plan_label = serializers.CharField(source="get_plan_key_display", read_only=True)

    class Meta:
        model = BoostPaymentSubmission
        fields = [
            "id",
            "payment_method",
            "payment_method_label",
            "plan_key",
            "plan_label",
            "amount_inr",
            "transaction_id",
            "status",
            "admin_note",
            "reviewed_at",
            "activated_at",
            "expires_at",
            "created_at",
            "updated_at",
        ]
