from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0003_userprofile_setup_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="height",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="hair_color",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="weight",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="smoke",
            field=models.CharField(blank=True, max_length=40),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="body_type",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="drugs",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="marital_status",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="drink",
            field=models.CharField(blank=True, max_length=40),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="children",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="relation_type",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="religion",
            field=models.CharField(blank=True, max_length=80),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="ethnicity",
            field=models.CharField(blank=True, max_length=80),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="self_description",
            field=models.TextField(blank=True),
        ),
    ]
