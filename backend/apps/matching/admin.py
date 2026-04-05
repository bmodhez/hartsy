from django.contrib import admin

from .models import UserReport


@admin.register(UserReport)
class UserReportAdmin(admin.ModelAdmin):
    list_display = ("id", "reporter", "reported_user", "reason_label", "other_text_preview", "created_at")
    search_fields = ("reporter__username", "reported_user__username", "other_text")
    list_filter = ("reason", "created_at")
    list_select_related = ("reporter", "reported_user")
    readonly_fields = ("created_at", "other_text")

    @admin.display(description="Reason")
    def reason_label(self, obj):
        return obj.get_reason_display()

    @admin.display(description="Details")
    def other_text_preview(self, obj):
        text = str(obj.other_text or "").strip()
        if not text:
            return "-"
        if len(text) <= 50:
            return text
        return f"{text[:47]}..."