import json
from functools import lru_cache
from math import asin, cos, radians, sin, sqrt
from urllib.error import HTTPError, URLError
from urllib.parse import quote_plus
from urllib.request import Request, urlopen


GEOCODE_TIMEOUT_SECONDS = 2.5
GEOCODE_USER_AGENT = "HartsyDistanceResolver/1.0"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371
    d_lat = radians(lat2 - lat1)
    d_lon = radians(lon2 - lon1)
    a = sin(d_lat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lon / 2) ** 2
    return 2 * radius * asin(sqrt(a))


def _normalize_city_query(city_value) -> str:
    return " ".join(str(city_value or "").strip().split())


@lru_cache(maxsize=512)
def _geocode_city_coordinates(city_query: str):
    normalized_query = _normalize_city_query(city_query)
    if not normalized_query:
        return None

    request_url = (
        "https://nominatim.openstreetmap.org/search?format=json&limit=1&q="
        f"{quote_plus(normalized_query)}"
    )
    request = Request(
        request_url,
        headers={
            "User-Agent": GEOCODE_USER_AGENT,
            "Accept": "application/json",
        },
    )

    try:
        with urlopen(request, timeout=GEOCODE_TIMEOUT_SECONDS) as response:
            payload = response.read().decode("utf-8", errors="ignore")
    except (HTTPError, URLError, TimeoutError, ValueError):
        return None

    try:
        data = json.loads(payload)
    except json.JSONDecodeError:
        return None

    if not isinstance(data, list) or not data:
        return None

    first_match = data[0] if isinstance(data[0], dict) else {}
    try:
        latitude = float(first_match.get("lat"))
        longitude = float(first_match.get("lon"))
    except (TypeError, ValueError):
        return None

    return latitude, longitude


def resolve_coordinates(latitude, longitude, city_value):
    try:
        if latitude is not None and longitude is not None:
            return float(latitude), float(longitude)
    except (TypeError, ValueError):
        pass

    return _geocode_city_coordinates(_normalize_city_query(city_value))
