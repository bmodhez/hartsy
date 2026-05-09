from django.urls import path

from .views import (
    blocked_users_view,
    chat_inbox_view,
    delete_message_view,
    delete_conversation_view,
    edit_message_view,
    list_messages_view,
    mark_messages_read_view,
    send_message_view,
    toggle_block_view,
    voice_note_view,
)

urlpatterns = [
    path("blocks/", blocked_users_view),
    path("inbox/", chat_inbox_view),
    path("matches/<int:match_id>/messages/", list_messages_view),
    path("matches/<int:match_id>/messages/send/", send_message_view),
    path("matches/<int:match_id>/messages/mark-read/", mark_messages_read_view),
    path("messages/<int:message_id>/edit/", edit_message_view),
    path("messages/<int:message_id>/delete/", delete_message_view),
    path("messages/<int:message_id>/voice/", voice_note_view),
    path("matches/<int:match_id>/block/", toggle_block_view),
    path("matches/<int:match_id>/delete/", delete_conversation_view),
]
