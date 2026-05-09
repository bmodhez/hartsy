import json
from datetime import timedelta

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth.models import User
from django.utils import timezone

from apps.accounts.models import UserProfile
from apps.matching.models import Match
from .crypto import decrypt_message, encrypt_message
from .models import ChatMessage


FREE_CHAT_MESSAGE_LIMIT = 3
CHAT_RETENTION_DAYS = 3


class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.match_id = self.scope["url_route"]["kwargs"]["match_id"]
        self.room_group_name = f"chat_{self.match_id}"

        user = self.scope["user"]
        if not user.is_authenticated or not await self._is_member(user.id, self.match_id):
            await self.close(code=4003)
            return

        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive(self, text_data):
        payload = json.loads(text_data)
        body = payload.get("body", "").strip()
        if not body:
            return

        can_send, error_payload = await self._can_send_message(self.scope["user"].id, self.match_id)
        if not can_send:
            await self.send(text_data=json.dumps(error_payload))
            return

        message = await self._store_message(self.scope["user"].id, self.match_id, body)

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                "type": "chat.message",
                "message": {
                    "id": message.id,
                    "sender": message.sender_id,
                    "body": decrypt_message(message.encrypted_body),
                    "created_at": message.created_at.isoformat(),
                },
            },
        )

    async def chat_message(self, event):
        await self.send(text_data=json.dumps(event["message"]))

    @sync_to_async
    def _is_member(self, user_id: int, match_id: int) -> bool:
        match = Match.objects.filter(id=match_id).first()
        if not match:
            return False
        return user_id in [match.user_one_id, match.user_two_id]

    @sync_to_async
    def _store_message(self, user_id: int, match_id: int, body: str):
        match = Match.objects.get(id=match_id)
        return ChatMessage.objects.create(
            match=match,
            sender_id=user_id,
            encrypted_body=encrypt_message(body),
        )

    @sync_to_async
    def _can_send_message(self, user_id: int, match_id: int):
        cutoff = timezone.now() - timedelta(days=CHAT_RETENTION_DAYS)
        ChatMessage.objects.filter(match_id=match_id, created_at__lt=cutoff).delete()

        user = User.objects.filter(id=user_id).only("is_staff", "is_superuser").first()
        profile = UserProfile.objects.filter(user_id=user_id).only("is_premium_member").first()
        has_unlimited_access = bool(
            (user and (user.is_staff or user.is_superuser)) or (profile and profile.is_premium_member)
        )

        if has_unlimited_access:
            return True, None

        sent_count = ChatMessage.objects.filter(match_id=match_id, sender_id=user_id).count()
        if sent_count >= FREE_CHAT_MESSAGE_LIMIT:
            return (
                False,
                {
                    "detail": "Free plan allows only 3 messages per chat. Upgrade to Hartsy Premium to continue messaging.",
                    "code": "free_message_limit",
                    "free_limit": FREE_CHAT_MESSAGE_LIMIT,
                },
            )

        return True, None
