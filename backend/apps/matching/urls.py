from django.urls import path

from .views import (
    admin_report_reply_view,
    admin_reports_dashboard_view,
    blind_reveal_view,
    candidates_view,
    incoming_requests_view,
    my_matches_view,
    profile_views_view,
    report_user_view,
    swipe_view,
)

urlpatterns = [
    path("candidates/", candidates_view),
    path("swipe/", swipe_view),
    path("reports/", report_user_view),
    path("reports/admin-dashboard/", admin_reports_dashboard_view),
    path("reports/admin-reply/", admin_report_reply_view),
    path("matches/", my_matches_view),
    path("incoming-requests/", incoming_requests_view),
    path("blind-reveal/<int:match_id>/", blind_reveal_view),
    path("profile-views/", profile_views_view),
]
