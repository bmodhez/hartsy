from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0015_userprofile_ban_fields"),
    ]

    operations = [
        migrations.AlterField(
            model_name="profilephotosubmission",
            name="photo",
            field=models.FileField(max_length=500, upload_to="profile_submissions/%Y/%m/"),
        ),
    ]
