from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone

from apps.matching.models import Match


class ChatMessage(models.Model):
    MESSAGE_TYPE_TEXT = "text"
    MESSAGE_TYPE_VOICE = "voice"
    MESSAGE_TYPE_VOICE_EXPIRED = "voice_expired"
    MESSAGE_TYPE_CHOICES = (
        (MESSAGE_TYPE_TEXT, "Text"),
        (MESSAGE_TYPE_VOICE, "Voice note"),
        (MESSAGE_TYPE_VOICE_EXPIRED, "Voice note expired"),
    )

    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(User, on_delete=models.CASCADE, related_name="chat_messages")
    encrypted_body = models.TextField()
    message_type = models.CharField(max_length=20, choices=MESSAGE_TYPE_CHOICES, default=MESSAGE_TYPE_TEXT)
    voice_note_data = models.BinaryField(null=True, blank=True)
    voice_note_mime = models.CharField(max_length=80, blank=True)
    voice_note_name = models.CharField(max_length=160, blank=True)
    voice_note_size = models.PositiveIntegerField(default=0)
    voice_duration_sec = models.PositiveSmallIntegerField(default=0)
    voice_expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at"]


def expire_voice_message(message: ChatMessage, expired_at=None) -> bool:
    if not message:
        return False

    if message.message_type != ChatMessage.MESSAGE_TYPE_VOICE:
        return False

    message.message_type = ChatMessage.MESSAGE_TYPE_VOICE_EXPIRED
    message.voice_note_data = None
    message.voice_note_mime = ""
    message.voice_note_name = ""
    message.voice_note_size = 0
    message.voice_duration_sec = 0
    message.voice_expires_at = expired_at or timezone.now()
    message.save(
        update_fields=[
            "message_type",
            "voice_note_data",
            "voice_note_mime",
            "voice_note_name",
            "voice_note_size",
            "voice_duration_sec",
            "voice_expires_at",
        ]
    )
    return True


class ChatBlock(models.Model):
    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="chat_blocks")
    blocked_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name="chat_blocks_created")
    blocked_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="chat_blocks_received")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["match", "blocked_by", "blocked_user"], name="unique_match_block_relation")
        ]
        ordering = ["-created_at"]
