from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0014_boostpaymentsubmission"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="ban_reason",
            field=models.CharField(blank=True, max_length=220),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="banned_until",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
