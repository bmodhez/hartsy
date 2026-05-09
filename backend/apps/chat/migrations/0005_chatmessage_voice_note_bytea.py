from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("chat", "0004_chatmessage_voice_fields"),
    ]

    operations = [
        migrations.RemoveField(
            model_name="chatmessage",
            name="voice_note",
        ),
        migrations.AddField(
            model_name="chatmessage",
            name="voice_note_data",
            field=models.BinaryField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="chatmessage",
            name="voice_note_mime",
            field=models.CharField(blank=True, max_length=80),
        ),
        migrations.AddField(
            model_name="chatmessage",
            name="voice_note_name",
            field=models.CharField(blank=True, max_length=160),
        ),
        migrations.AddField(
            model_name="chatmessage",
            name="voice_note_size",
            field=models.PositiveIntegerField(default=0),
        ),
    ]
