from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0006_profilephotosubmission_usernotification"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="is_ghost_mode",
            field=models.BooleanField(default=False),
        ),
    ]
