from datetime import timedelta

from django.contrib.auth.models import User
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.accounts.models import UserProfile
from apps.matching.models import Match
from .crypto import decrypt_message, encrypt_message
from .models import ChatMessage
from .serializers import ChatMessageSerializer


FREE_CHAT_MESSAGE_LIMIT = 3


def _has_unlimited_chat_access(user: User, profile=None) -> bool:
    if not user:
        return False
    if bool(user.is_staff or user.is_superuser):
        return True
    return bool(profile and getattr(profile, "is_premium_member", False))


def _get_match_for_user(match_id: int, user_id: int):
    match = Match.objects.filter(id=match_id).first()
    if not match:
        return None, Response({"detail": "Match not found"}, status=status.HTTP_404_NOT_FOUND)

    if user_id not in [match.user_one_id, match.user_two_id]:
        return None, Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    return match, None


@api_view(["GET"])
def chat_inbox_view(request):
    me = request.user
    now = timezone.now()
    profile = getattr(me, "profile", None)
    has_unlimited_access = _has_unlimited_chat_access(me, profile)

    matches = (
        Match.objects.filter(Q(user_one=me) | Q(user_two=me))
        .select_related("user_one", "user_two", "user_one__profile", "user_two__profile")
        .order_by("-matched_at")
    )

    conversations = []
    for match in matches:
        other_user = match.user_two if match.user_one_id == me.id else match.user_one
        other_profile = getattr(other_user, "profile", None)

        is_recently_active = bool(
            other_profile
            and other_profile.last_active_at
            and (now - other_profile.last_active_at) <= timedelta(seconds=35)
        )
        other_is_online = bool(
            other_profile
            and other_profile.is_online_now
            and is_recently_active
            and not other_profile.is_ghost_mode
        )

        last_message = (
            ChatMessage.objects.filter(match=match)
            .select_related("sender")
            .order_by("-created_at")
            .first()
        )
        unread_count = ChatMessage.objects.filter(
            match=match,
            read_at__isnull=True,
        ).exclude(sender=me).count()
        my_sent_count = ChatMessage.objects.filter(match=match, sender=me).count()
        free_limit_reached = (not has_unlimited_access) and my_sent_count >= FREE_CHAT_MESSAGE_LIMIT

        conversations.append(
            {
                "match_id": match.id,
                "other_user_id": other_user.id,
                "other_username": other_user.username,
                "other_display_name": (
                    other_profile.display_name if other_profile and str(other_profile.display_name or "").strip() else other_user.username
                ),
                "other_avatar_url": other_profile.avatar_url if other_profile else "",
                "other_is_online": other_is_online,
                "other_last_active_at": other_profile.last_active_at if other_profile else None,
                "last_message_body": decrypt_message(last_message.encrypted_body) if last_message else "",
                "last_message_sender_id": last_message.sender_id if last_message else None,
                "last_message_created_at": last_message.created_at if last_message else None,
                "unread_count": unread_count,
                "my_sent_count": my_sent_count,
                "free_limit": FREE_CHAT_MESSAGE_LIMIT,
                "free_limit_reached": free_limit_reached,
                "sort_at": last_message.created_at if last_message else match.matched_at,
            }
        )

    conversations.sort(key=lambda item: item["sort_at"], reverse=True)
    for item in conversations:
        item.pop("sort_at", None)

    unread_total = sum(int(item.get("unread_count") or 0) for item in conversations)
    return Response({"conversations": conversations, "unread_total": unread_total})


@api_view(["GET"])
def list_messages_view(request, match_id: int):
    match, error_response = _get_match_for_user(match_id, request.user.id)
    if error_response:
        return error_response

    ChatMessage.objects.filter(match=match, read_at__isnull=True).exclude(sender=request.user).update(read_at=timezone.now())
    messages = ChatMessage.objects.filter(match=match).select_related("sender", "sender__profile")
    return Response(ChatMessageSerializer(messages, many=True).data)


@api_view(["POST"])
def send_message_view(request, match_id: int):
    match, error_response = _get_match_for_user(match_id, request.user.id)
    if error_response:
        return error_response

    profile = getattr(request.user, "profile", None)
    has_unlimited_access = _has_unlimited_chat_access(request.user, profile)
    sent_count = ChatMessage.objects.filter(match=match, sender=request.user).count()

    if not has_unlimited_access:
        if sent_count >= FREE_CHAT_MESSAGE_LIMIT:
            return Response(
                {
                    "detail": "Free plan allows only 3 messages per chat. Upgrade to Hartsy Premium to continue messaging.",
                    "code": "free_message_limit",
                    "free_limit": FREE_CHAT_MESSAGE_LIMIT,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

    body = request.data.get("body", "").strip()
    if not body:
        return Response({"detail": "Message body is required"}, status=status.HTTP_400_BAD_REQUEST)
    if len(body) > 1500:
        return Response({"detail": "Message is too long."}, status=status.HTTP_400_BAD_REQUEST)

    message = ChatMessage.objects.create(
        match=match,
        sender=request.user,
        encrypted_body=encrypt_message(body),
    )

    next_sent_count = sent_count + 1
    serializer_data = ChatMessageSerializer(message).data
    serializer_data["my_sent_count"] = next_sent_count
    serializer_data["free_limit"] = FREE_CHAT_MESSAGE_LIMIT
    serializer_data["free_limit_reached_after_send"] = (not has_unlimited_access) and (next_sent_count >= FREE_CHAT_MESSAGE_LIMIT)

    return Response(serializer_data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
def mark_messages_read_view(request, match_id: int):
    match, error_response = _get_match_for_user(match_id, request.user.id)
    if error_response:
        return error_response

    marked_count = ChatMessage.objects.filter(match=match, read_at__isnull=True).exclude(sender=request.user).update(
        read_at=timezone.now()
    )
    return Response({"marked_count": marked_count})
