from django.contrib import admin
from django.utils.html import format_html

from .models import OTPCode, PremiumPaymentSubmission, ProfilePhotoSubmission, UserNotification, UserProfile


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "display_name", "city", "is_premium_member", "is_profile_setup_complete", "created_at")
    search_fields = ("user__username", "display_name", "city")
    list_filter = ("is_premium_member", "is_profile_setup_complete", "gender", "looking_for")


@admin.register(OTPCode)
class OTPCodeAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "channel", "destination", "is_used", "expires_at", "created_at")
    search_fields = ("user__username", "destination")
    list_filter = ("channel", "is_used")


@admin.register(UserNotification)
class UserNotificationAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "level", "is_read", "created_at")
    search_fields = ("user__username", "message")
    list_filter = ("level", "is_read")


@admin.action(description="Approve selected profile photos")
def approve_selected_photos(modeladmin, request, queryset):
    approved_count = 0
    for submission in queryset.select_related("user"):
        if submission.status != "pending":
            continue
        submission.approve(request.user)
        approved_count += 1
    modeladmin.message_user(request, f"Approved {approved_count} photo submission(s).")


@admin.action(description="Reject selected profile photos")
def reject_selected_photos(modeladmin, request, queryset):
    rejected_count = 0
    for submission in queryset.select_related("user"):
        if submission.status != "pending":
            continue
        submission.reject(request.user)
        rejected_count += 1
    modeladmin.message_user(request, f"Rejected {rejected_count} photo submission(s).")


@admin.action(description="Approve selected premium payments")
def approve_selected_premium_payments(modeladmin, request, queryset):
    approved_count = 0
    for submission in queryset.select_related("user"):
        if submission.status != "pending":
            continue
        submission.approve(request.user)
        approved_count += 1
    modeladmin.message_user(request, f"Approved {approved_count} premium payment submission(s).")


@admin.action(description="Reject selected premium payments")
def reject_selected_premium_payments(modeladmin, request, queryset):
    rejected_count = 0
    for submission in queryset.select_related("user"):
        if submission.status != "pending":
            continue
        submission.reject(request.user)
        rejected_count += 1
    modeladmin.message_user(request, f"Rejected {rejected_count} premium payment submission(s).")


@admin.register(ProfilePhotoSubmission)
class ProfilePhotoSubmissionAdmin(admin.ModelAdmin):
    change_list_template = "admin/accounts/profilephotosubmission/change_list.html"
    list_display = (
        "id",
        "user",
        "status",
        "photo_preview",
        "reviewed_by",
        "reviewed_at",
        "created_at",
    )
    search_fields = ("user__username", "admin_note")
    list_filter = ("status", "created_at", "reviewed_at")
    list_select_related = ("user", "reviewed_by")
    readonly_fields = ("photo_preview", "created_at", "updated_at")
    actions = (approve_selected_photos, reject_selected_photos)

    def changelist_view(self, request, extra_context=None):
        extra_context = extra_context or {}
        base_queryset = ProfilePhotoSubmission.objects.select_related("user", "reviewed_by")

        pending_queryset = base_queryset.filter(status="pending")
        approved_queryset = base_queryset.filter(status="approved")
        rejected_queryset = base_queryset.filter(status="rejected")

        pending_items = list(pending_queryset.order_by("-created_at")[:8])
        approved_items = list(approved_queryset.order_by("-reviewed_at", "-created_at")[:8])
        rejected_items = list(rejected_queryset.order_by("-reviewed_at", "-created_at")[:8])

        extra_context.update(
            {
                "pending_items": pending_items,
                "approved_items": approved_items,
                "rejected_items": rejected_items,
                "pending_count": pending_queryset.count(),
                "approved_count": approved_queryset.count(),
                "rejected_count": rejected_queryset.count(),
            }
        )
        return super().changelist_view(request, extra_context=extra_context)

    @admin.display(description="Preview")
    def photo_preview(self, obj):
        if not obj.photo:
            return "No photo"
        return format_html(
            '<a href="{}" target="_blank" rel="noopener noreferrer">'
            '<img src="{}" style="height: 52px; width: 52px; object-fit: cover; border-radius: 6px;"/>'
            "</a>",
            obj.photo.url,
            obj.photo.url,
        )


@admin.register(PremiumPaymentSubmission)
class PremiumPaymentSubmissionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "payment_method",
        "billing_cycle",
        "amount_inr",
        "transaction_id",
        "status",
        "activated_at",
        "expires_at",
        "reviewed_by",
        "reviewed_at",
        "created_at",
    )
    search_fields = ("user__username", "user__email", "transaction_id", "admin_note")
    list_filter = ("status", "payment_method", "billing_cycle", "created_at", "reviewed_at")
    list_select_related = ("user", "reviewed_by")
    actions = (approve_selected_premium_payments, reject_selected_premium_payments)
