import httpx
from typing import List, Dict, Any, Optional
from app.config import settings


PLACES_BASE_URL = "https://maps.googleapis.com/maps/api/place"


async def search_places(
    query: str,
    location: str,
    place_type: str = "restaurant",
    max_results: int = 10,
) -> List[Dict[str, Any]]:
    """Search places via Google Places Text Search API."""
    if not settings.google_places_api_key:
        return _mock_places(query, place_type, max_results)

    async with httpx.AsyncClient() as client:
        params = {
            "query": f"{query} in {location}",
            "type": place_type,
            "key": settings.google_places_api_key,
        }
        resp = await client.get(f"{PLACES_BASE_URL}/textsearch/json", params=params)
        data = resp.json()

    results = []
    for p in data.get("results", [])[:max_results]:
        geo = p.get("geometry", {}).get("location", {})
        photo_url = None
        if p.get("photos"):
            ref = p["photos"][0]["photo_reference"]
            photo_url = (
                f"{PLACES_BASE_URL}/photo?maxwidth=400"
                f"&photoreference={ref}&key={settings.google_places_api_key}"
            )
        results.append(
            {
                "name": p.get("name", ""),
                "address": p.get("formatted_address", ""),
                "lat": geo.get("lat", 0),
                "lng": geo.get("lng", 0),
                "rating": p.get("rating"),
                "price_level": p.get("price_level"),
                "place_id": p.get("place_id"),
                "photo_url": photo_url,
                "types": p.get("types", []),
            }
        )
    return results


async def get_city_coordinates(city: str, country: str) -> Optional[Dict[str, float]]:
    """Get city center coordinates via Geocoding API."""
    if not settings.google_places_api_key:
        return {"lat": 35.6762, "lng": 139.6503}  # Default: Tokyo

    async with httpx.AsyncClient() as client:
        params = {
            "address": f"{city}, {country}",
            "key": settings.google_places_api_key,
        }
        resp = await client.get(
            "https://maps.googleapis.com/maps/api/geocode/json", params=params
        )
        data = resp.json()

    results = data.get("results", [])
    if results:
        loc = results[0]["geometry"]["location"]
        return {"lat": loc["lat"], "lng": loc["lng"]}
    return None


# ── Mock data for development without API keys ──────────────────────────────

def _mock_places(query: str, place_type: str, max_results: int) -> List[Dict]:
    base_lat, base_lng = 35.6762, 139.6503  # Tokyo as default
    mock = []
    names = (
        ["Sakura Bistro", "Ramen House", "Sushi Zen", "Tempura Garden", "Izakaya Yuki"]
        if place_type == "restaurant"
        else ["Historic Temple", "City Museum", "Central Park", "Art Gallery", "Old Market"]
    )
    for i, name in enumerate(names[:max_results]):
        mock.append(
            {
                "name": f"{name} ({query})",
                "address": f"{i+1} Example Street, City Center",
                "lat": base_lat + (i * 0.005),
                "lng": base_lng + (i * 0.005),
                "rating": round(3.8 + i * 0.1, 1),
                "price_level": (i % 3) + 1,
                "place_id": f"mock_place_{place_type}_{i}",
                "photo_url": None,
                "types": [place_type],
            }
        )
    return mock
