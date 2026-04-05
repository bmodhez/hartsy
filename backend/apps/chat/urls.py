from django.urls import path

from .views import chat_inbox_view, list_messages_view, mark_messages_read_view, send_message_view

urlpatterns = [
    path("inbox/", chat_inbox_view),
    path("matches/<int:match_id>/messages/", list_messages_view),
    path("matches/<int:match_id>/messages/send/", send_message_view),
    path("matches/<int:match_id>/messages/mark-read/", mark_messages_read_view),
]
