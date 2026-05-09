from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("chat", "0003_chatblock"),
    ]

    operations = [
        migrations.AddField(
            model_name="chatmessage",
            name="message_type",
            field=models.CharField(
                choices=[("text", "Text"), ("voice", "Voice note"), ("voice_expired", "Voice note expired")],
                default="text",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="chatmessage",
            name="voice_duration_sec",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="chatmessage",
            name="voice_expires_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="chatmessage",
            name="voice_note",
            field=models.FileField(blank=True, upload_to="chat_voice_notes/%Y/%m/%d/"),
        ),
    ]
