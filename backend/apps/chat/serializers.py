from rest_framework import serializers
from django.utils import timezone

from .crypto import decrypt_message
from .models import ChatMessage


class ChatMessageSerializer(serializers.ModelSerializer):
    body = serializers.SerializerMethodField()
    voice_note_url = serializers.SerializerMethodField()
    is_voice_expired = serializers.SerializerMethodField()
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
            "message_type",
            "body",
            "voice_note_url",
            "voice_duration_sec",
            "is_voice_expired",
            "created_at",
            "read_at",
        ]

    def get_body(self, obj):
        if obj.message_type == ChatMessage.MESSAGE_TYPE_VOICE_EXPIRED:
            return "Voice note expired"
        if obj.message_type == ChatMessage.MESSAGE_TYPE_VOICE:
            return "Voice note"
        return decrypt_message(obj.encrypted_body)

    def get_voice_note_url(self, obj):
        if obj.message_type != ChatMessage.MESSAGE_TYPE_VOICE:
            return ""
        if not obj.voice_note_data:
            return ""
        return f"/api/chat/messages/{obj.id}/voice/"

    def get_is_voice_expired(self, obj):
        if obj.message_type == ChatMessage.MESSAGE_TYPE_VOICE_EXPIRED:
            return True
        if obj.message_type != ChatMessage.MESSAGE_TYPE_VOICE:
            return False
        if not obj.voice_note_data:
            return True
        if obj.voice_expires_at and obj.voice_expires_at <= timezone.now():
            return True
        return False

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
