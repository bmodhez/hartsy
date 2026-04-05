from rest_framework import serializers

from .crypto import decrypt_message
from .models import ChatMessage


class ChatMessageSerializer(serializers.ModelSerializer):
    body = serializers.SerializerMethodField()
    sender_username = serializers.CharField(source="sender.username", read_only=True)
    sender_display_name = serializers.SerializerMethodField()
    sender_avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = ChatMessage
        fields = [
            "id",
            "match",
            "sender",
            "sender_username",
            "sender_display_name",
            "sender_avatar_url",
            "body",
            "created_at",
            "read_at",
        ]

    def get_body(self, obj):
        return decrypt_message(obj.encrypted_body)

    def get_sender_display_name(self, obj):
        profile = getattr(obj.sender, "profile", None)
        if profile and str(profile.display_name or "").strip():
            return profile.display_name
        return obj.sender.username

    def get_sender_avatar_url(self, obj):
        profile = getattr(obj.sender, "profile", None)
        if not profile:
            return ""
        return profile.avatar_url
