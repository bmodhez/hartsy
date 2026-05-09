from rest_framework import serializers

from .models import ReportReason, Swipe, SwipeAction


class SwipeSerializer(serializers.Serializer):
    to_user_id = serializers.IntegerField()
    action = serializers.ChoiceField(choices=SwipeAction.choices)
    pass_hours = serializers.IntegerField(default=24, min_value=0, max_value=720)


class SwipeResultSerializer(serializers.Serializer):
    status = serializers.CharField()
    is_match = serializers.BooleanField()
    match_id = serializers.IntegerField(allow_null=True)


class UserReportSerializer(serializers.Serializer):
    to_user_id = serializers.IntegerField()
    reason = serializers.ChoiceField(choices=ReportReason.choices)
    other_text = serializers.CharField(required=False, allow_blank=True, max_length=150, trim_whitespace=True)

    def validate(self, attrs):
        reason = attrs.get("reason")
        other_text = str(attrs.get("other_text") or "").strip()

        if reason == ReportReason.OTHER and not other_text:
            raise serializers.ValidationError({"other_text": "Please provide details for Other reason."})

        attrs["other_text"] = other_text if reason == ReportReason.OTHER else ""
        return attrs
