from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0016_alter_profilephotosubmission_photo"),
    ]

    operations = [
        migrations.AlterField(
            model_name="boostpaymentsubmission",
            name="payment_method",
            field=models.CharField(
                choices=[("gpay", "GPay"), ("paypal", "PayPal"), ("razorpay", "Razorpay")],
                max_length=16,
            ),
        ),
        migrations.AlterField(
            model_name="premiumpaymentsubmission",
            name="payment_method",
            field=models.CharField(
                choices=[("gpay", "GPay"), ("paypal", "PayPal"), ("razorpay", "Razorpay")],
                max_length=16,
            ),
        ),
    ]
