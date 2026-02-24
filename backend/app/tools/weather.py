import httpx
from app.config import settings


async def get_weather(city: str, country: str) -> str:
    """Get current weather for travel planning context."""
    if not settings.openweather_api_key:
        return f"Weather in {city}: Mild and pleasant, ~20°C. Good conditions for sightseeing."

    async with httpx.AsyncClient() as client:
        params = {
            "q": f"{city},{country}",
            "appid": settings.openweather_api_key,
            "units": "metric",
        }
        try:
            resp = await client.get(
                "https://api.openweathermap.org/data/2.5/weather", params=params
            )
            data = resp.json()
            desc = data["weather"][0]["description"]
            temp = data["main"]["temp"]
            return f"Current weather in {city}: {desc.capitalize()}, {temp:.0f}°C"
        except Exception:
            return f"Weather data unavailable for {city}."
