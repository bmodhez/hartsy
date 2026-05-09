from django.http import HttpResponsePermanentRedirect


class ApexToWwwRedirectMiddleware:
    """Redirect apex domain requests to the www host."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        host = request.get_host().split(":", 1)[0].lower()
        if host == "hartsy.me":
            target = f"https://www.hartsy.me{request.get_full_path()}"
            return HttpResponsePermanentRedirect(target)
        return self.get_response(request)