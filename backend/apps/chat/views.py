from datetime import timedelta

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.accounts.models import UserProfile
from apps.matching.models import Match
from .crypto import decrypt_message, encrypt_message
from .models import ChatBlock, ChatMessage, expire_voice_message
from .serializers import ChatMessageSerializer


FREE_CHAT_MESSAGE_LIMIT = 3
MAX_CHAT_MESSAGES_PER_MATCH = 500
MAX_VOICE_NOTE_SECONDS = 15
MAX_DAILY_VOICE_NOTES = 5
MAX_VOICE_NOTE_UPLOAD_BYTES = 2 * 1024 * 1024


def _trim_match_messages(match: Match):
    if match is None:
        return

    stale_message_ids = list(
        ChatMessage.objects.filter(match=match)
        .order_by("-created_at")
        .values_list("id", flat=True)[MAX_CHAT_MESSAGES_PER_MATCH:]
    )

    if stale_message_ids:
        ChatMessage.objects.filter(id__in=stale_message_ids).delete()


def _purge_expired_chat_messages(match=None):
    # Time-based auto-deletion is disabled. Retention is controlled by message count cap.
    return


def _expire_stale_voice_notes(limit=200):
    now = timezone.now()
    stale_voice_notes = (
        ChatMessage.objects.filter(message_type=ChatMessage.MESSAGE_TYPE_VOICE)
        .filter(Q(voice_expires_at__lte=now) | Q(created_at__date__lt=now.date()))
        .order_by("created_at")[: max(1, int(limit or 200))]
    )

    for item in stale_voice_notes:
        expire_voice_message(item, expired_at=now)


def _build_last_message_preview(message: ChatMessage) -> str:
    if not message:
        return ""
    if message.message_type == ChatMessage.MESSAGE_TYPE_VOICE_EXPIRED:
        return "Voice note expired"
    if message.message_type == ChatMessage.MESSAGE_TYPE_VOICE:
        return "Voice note"
    return decrypt_message(message.encrypted_body)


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


def _get_message_for_user(message_id: int, user_id: int):
    message = ChatMessage.objects.select_related("match").filter(id=message_id).first()
    if not message:
        return None, Response({"detail": "Message not found"}, status=status.HTTP_404_NOT_FOUND)

    match = message.match
    if user_id not in [match.user_one_id, match.user_two_id]:
        return None, Response({"detail": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

    return message, None


def _get_other_user_from_match(match: Match, me: User):
    if not match or not me:
        return None
    return match.user_two if match.user_one_id == me.id else match.user_one


def _get_match_block_flags(match: Match, me: User):
    if not match or not me:
        return False, False

    other_user = _get_other_user_from_match(match, me)
    if not other_user:
        return False, False

    is_blocked_by_me = ChatBlock.objects.filter(match=match, blocked_by=me, blocked_user=other_user).exists()
    is_blocked_by_other = ChatBlock.objects.filter(match=match, blocked_by=other_user, blocked_user=me).exists()
    return is_blocked_by_me, is_blocked_by_other


@api_view(["GET"])
def chat_inbox_view(request):
    me = request.user
    now = timezone.now()
    _purge_expired_chat_messages()
    _expire_stale_voice_notes(limit=240)
    profile = getattr(me, "profile", None)
    has_unlimited_access = _has_unlimited_chat_access(me, profile)

    matches = (
        Match.objects.filter(Q(user_one=me) | Q(user_two=me))
        .select_related("user_one", "user_two", "user_one__profile", "user_two__profile")
        .order_by("-matched_at")
    )

    match_ids = [match.id for match in matches]
    blocked_by_me_match_ids = set(
        ChatBlock.objects.filter(match_id__in=match_ids, blocked_by=me).values_list("match_id", flat=True)
    )
    blocked_by_other_match_ids = set(
        ChatBlock.objects.filter(match_id__in=match_ids, blocked_user=me).values_list("match_id", flat=True)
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
                "last_message_body": _build_last_message_preview(last_message) if last_message else "",
                "last_message_sender_id": last_message.sender_id if last_message else None,
                "last_message_created_at": last_message.created_at if last_message else None,
                "unread_count": unread_count,
                "my_sent_count": my_sent_count,
                "free_limit": FREE_CHAT_MESSAGE_LIMIT,
                "free_limit_reached": free_limit_reached,
                "is_blocked_by_me": match.id in blocked_by_me_match_ids,
                "is_blocked_by_other": match.id in blocked_by_other_match_ids,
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

    _expire_stale_voice_notes(limit=240)
    _purge_expired_chat_messages(match=match)
    _trim_match_messages(match)
    ChatMessage.objects.filter(match=match, read_at__isnull=True).exclude(sender=request.user).update(read_at=timezone.now())
    messages = ChatMessage.objects.filter(match=match).select_related("sender", "sender__profile")
    return Response(ChatMessageSerializer(messages, many=True).data)


@api_view(["POST"])
def send_message_view(request, match_id: int):
    match, error_response = _get_match_for_user(match_id, request.user.id)
    if error_response:
        return error_response

    _expire_stale_voice_notes(limit=240)
    _purge_expired_chat_messages(match=match)
    is_blocked_by_me, is_blocked_by_other = _get_match_block_flags(match, request.user)
    if is_blocked_by_other:
        return Response(
            {
                "detail": "You have been blocked by this user.",
                "code": "chat_blocked_by_other",
            },
            status=status.HTTP_403_FORBIDDEN,
        )
    if is_blocked_by_me:
        return Response(
            {
                "detail": "You have blocked this user. Unblock to continue messaging.",
                "code": "chat_blocked_by_me",
            },
            status=status.HTTP_403_FORBIDDEN,
        )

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

    voice_file = request.FILES.get("voice_note") or request.FILES.get("audio")
    requested_type = str(request.data.get("message_type") or "").strip().lower()
    is_voice_note = bool(voice_file) or requested_type == ChatMessage.MESSAGE_TYPE_VOICE

    if is_voice_note:
        if not voice_file:
            return Response({"detail": "voice_note file is required."}, status=status.HTTP_400_BAD_REQUEST)

        content_type = str(getattr(voice_file, "content_type", "") or "").lower()
        file_name = str(getattr(voice_file, "name", "") or "").lower()
        if "webm" not in content_type and not file_name.endswith(".webm"):
            return Response({"detail": "Voice note must be in .webm format."}, status=status.HTTP_400_BAD_REQUEST)

        if int(getattr(voice_file, "size", 0) or 0) > MAX_VOICE_NOTE_UPLOAD_BYTES:
            return Response({"detail": "Voice note is too large."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            duration_sec = int(float(request.data.get("voice_duration_sec", 0) or 0))
        except (TypeError, ValueError):
            duration_sec = 0

        if duration_sec <= 0:
            return Response({"detail": "Voice note duration is required."}, status=status.HTTP_400_BAD_REQUEST)
        if duration_sec > MAX_VOICE_NOTE_SECONDS:
            return Response(
                {"detail": f"Voice note cannot be longer than {MAX_VOICE_NOTE_SECONDS} seconds."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        voice_note_count_today = ChatMessage.objects.filter(
            sender=request.user,
            message_type=ChatMessage.MESSAGE_TYPE_VOICE,
            created_at__date=timezone.localdate(),
        ).count()
        if voice_note_count_today >= MAX_DAILY_VOICE_NOTES:
            return Response(
                {
                    "detail": "Daily voice note limit reached (5 per day).",
                    "code": "voice_daily_limit",
                    "daily_limit": MAX_DAILY_VOICE_NOTES,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        voice_payload = voice_file.read()
        message = ChatMessage.objects.create(
            match=match,
            sender=request.user,
            encrypted_body=encrypt_message("Voice note"),
            message_type=ChatMessage.MESSAGE_TYPE_VOICE,
            voice_note_data=voice_payload,
            voice_note_mime=content_type,
            voice_note_name=str(getattr(voice_file, "name", "voice-note.webm") or "voice-note.webm"),
            voice_note_size=int(getattr(voice_file, "size", 0) or 0),
            voice_duration_sec=duration_sec,
            voice_expires_at=timezone.now() + timedelta(days=1),
        )
    else:
        body = str(request.data.get("body", "") or "").strip()
        if not body:
            return Response({"detail": "Message body is required"}, status=status.HTTP_400_BAD_REQUEST)
        if len(body) > 1500:
            return Response({"detail": "Message is too long."}, status=status.HTTP_400_BAD_REQUEST)

        message = ChatMessage.objects.create(
            match=match,
            sender=request.user,
            encrypted_body=encrypt_message(body),
            message_type=ChatMessage.MESSAGE_TYPE_TEXT,
        )

    _trim_match_messages(match)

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

    return Response({"marked_count": marked_count}, status=status.HTTP_200_OK)


@api_view(["PATCH"])
def edit_message_view(request, message_id: int):
    message, error_response = _get_message_for_user(message_id, request.user.id)
    if error_response:
        return error_response

    if message.sender_id != request.user.id:
        return Response({"detail": "Only sender can edit this message."}, status=status.HTTP_403_FORBIDDEN)

    body = str(request.data.get("body", "")).strip()
    if not body:
        return Response({"detail": "Message body is required"}, status=status.HTTP_400_BAD_REQUEST)
    if len(body) > 1500:
        return Response({"detail": "Message is too long."}, status=status.HTTP_400_BAD_REQUEST)

    message.encrypted_body = encrypt_message(body)
    message.save(update_fields=["encrypted_body"])

    return Response(ChatMessageSerializer(message).data, status=status.HTTP_200_OK)


@api_view(["DELETE"])
def delete_message_view(request, message_id: int):
    message, error_response = _get_message_for_user(message_id, request.user.id)
    if error_response:
        return error_response

    if message.sender_id != request.user.id:
        return Response({"detail": "Only sender can delete this message."}, status=status.HTTP_403_FORBIDDEN)

    match_id = message.match_id
    message.delete()

    return Response(
        {
            "detail": "Message deleted.",
            "message_id": message_id,
            "match_id": match_id,
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
def voice_note_view(request, message_id: int):
    message, error_response = _get_message_for_user(message_id, request.user.id)
    if error_response:
        return error_response

    if message.message_type != ChatMessage.MESSAGE_TYPE_VOICE:
        return Response({"detail": "Voice note not available."}, status=status.HTTP_404_NOT_FOUND)

    if not message.voice_note_data:
        return Response({"detail": "Voice note expired."}, status=status.HTTP_410_GONE)

    if message.voice_expires_at and message.voice_expires_at <= timezone.now():
        expire_voice_message(message, expired_at=timezone.now())
        return Response({"detail": "Voice note expired."}, status=status.HTTP_410_GONE)

    content_type = message.voice_note_mime or "audio/webm"
    response = HttpResponse(bytes(message.voice_note_data), content_type=content_type)
    response["Content-Length"] = str(int(message.voice_note_size or 0))
    response["Content-Disposition"] = "inline; filename=voice-note.webm"
    return response


@api_view(["POST"])
def delete_conversation_view(request, match_id: int):
    match, error_response = _get_match_for_user(match_id, request.user.id)
    if error_response:
        return error_response

    # Deleting the match removes chat messages/blocks via cascade for both users.
    with transaction.atomic():
        match.delete()

    return Response(
        {
            "detail": "Conversation deleted for both users.",
            "match_id": match_id,
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
def toggle_block_view(request, match_id: int):
    match, error_response = _get_match_for_user(match_id, request.user.id)
    if error_response:
        return error_response

    other_user = _get_other_user_from_match(match, request.user)
    if not other_user:
        return Response({"detail": "Unable to resolve chat participant."}, status=status.HTTP_400_BAD_REQUEST)

    existing = ChatBlock.objects.filter(match=match, blocked_by=request.user, blocked_user=other_user).first()
    if existing:
        existing.delete()
        is_blocked_by_me = False
    else:
        ChatBlock.objects.create(match=match, blocked_by=request.user, blocked_user=other_user)
        is_blocked_by_me = True

    is_blocked_by_other = ChatBlock.objects.filter(match=match, blocked_by=other_user, blocked_user=request.user).exists()

    return Response(
        {
            "match_id": match.id,
            "is_blocked_by_me": is_blocked_by_me,
            "is_blocked_by_other": is_blocked_by_other,
            "detail": "User blocked." if is_blocked_by_me else "User unblocked.",
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
def blocked_users_view(request):
    blocked_entries = (
        ChatBlock.objects.filter(blocked_by=request.user)
        .select_related("blocked_user", "blocked_user__profile")
        .order_by("-created_at")
    )

    payload = []
    for entry in blocked_entries:
        blocked_user = entry.blocked_user
        blocked_profile = getattr(blocked_user, "profile", None)
        display_name = (
            blocked_profile.display_name
            if blocked_profile and str(blocked_profile.display_name or "").strip()
            else blocked_user.username
        )

        payload.append(
            {
                "match_id": entry.match_id,
                "user_id": blocked_user.id,
                "username": blocked_user.username,
                "display_name": display_name,
                "blocked_at": entry.created_at.isoformat(),
            }
        )

    return Response({"blocked_users": payload}, status=status.HTTP_200_OK)
