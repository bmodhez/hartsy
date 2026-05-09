from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0004_userprofile_extra_setup_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="username_change_count",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="username_last_changed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
