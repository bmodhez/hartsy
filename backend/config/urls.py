from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.generic import TemplateView
from django.views.static import serve
from apps.accounts.views import (
    create_order_view,
    payu_payment_failure_view,
    payu_payment_success_view,
    verify_payment_view,
)

urlpatterns = [
    path("bhavin_rich/", admin.site.urls),
    path("payment/success/", payu_payment_success_view),
    path("payment/failure/", payu_payment_failure_view),
    path("api/create-order", create_order_view),
    path("api/create-order/", create_order_view),
    path("api/verify-payment", verify_payment_view),
    path("api/verify-payment/", verify_payment_view),
    path("api/accounts/", include("apps.accounts.urls")),
    path("api/matching/", include("apps.matching.urls")),
    path("api/chat/", include("apps.chat.urls")),
    re_path(r"^static/(?P<path>.*)$", serve, {"document_root": str(settings.STATIC_ROOT)}),
    re_path(r"^media/(?P<path>.*)$", serve, {"document_root": str(settings.MEDIA_ROOT)}),
]

frontend_dist_dir = settings.BASE_DIR / "frontend_dist"
if frontend_dist_dir.exists():
    urlpatterns += [
        re_path(r"^assets/(?P<path>.*)$", serve, {"document_root": str(frontend_dist_dir / "assets")}),
        re_path(
            r"^(?P<path>(?:favicon\.ico|sitelogo\.(?:png|jpe?g)|default-avatar\.svg))$",
            serve,
            {"document_root": str(frontend_dist_dir)},
        ),
        re_path(
            r"^(?!api/|bhavin_rich/|static/|media/)(?P<path>.*)$",
            TemplateView.as_view(template_name="index.html"),
            name="frontend-spa",
        ),
    ]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
