from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0002_alter_userprofile_display_name"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="date_of_birth",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="gender",
            field=models.CharField(blank=True, choices=[("male", "Male"), ("female", "Female")], max_length=10),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="interests",
            field=models.JSONField(default=list),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="is_profile_setup_complete",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="looking_for",
            field=models.CharField(blank=True, choices=[("male", "Male"), ("female", "Female"), ("everyone", "Everyone")], max_length=10),
        ),
    ]
