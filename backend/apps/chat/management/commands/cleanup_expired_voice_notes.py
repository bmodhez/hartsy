from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone

from apps.chat.models import ChatMessage, expire_voice_message


class Command(BaseCommand):
    help = "Expire old chat voice notes in batches and keep an in-chat expired marker."

    def add_arguments(self, parser):
        parser.add_argument("--batch-size", type=int, default=500, help="Maximum voice notes to process in one run.")

    def handle(self, *args, **options):
        now = timezone.now()
        batch_size = max(1, int(options.get("batch_size") or 500))

        queryset = (
            ChatMessage.objects.filter(message_type=ChatMessage.MESSAGE_TYPE_VOICE)
            .filter(Q(voice_expires_at__lte=now) | Q(created_at__date__lt=now.date()))
            .order_by("created_at")[:batch_size]
        )

        processed = 0
        for message in queryset:
            if expire_voice_message(message, expired_at=now):
                processed += 1

        self.stdout.write(self.style.SUCCESS(f"Expired voice notes processed: {processed}"))
