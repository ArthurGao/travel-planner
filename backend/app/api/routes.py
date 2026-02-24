import json
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from app.models.travel import TravelRequest, TravelPlan
from app.agents.travel_agent import run_travel_agent
from app.tools.places import search_places

router = APIRouter(prefix="/api", tags=["travel"])


@router.post("/plan", response_model=TravelPlan)
async def create_travel_plan(request: TravelRequest):
    """Generate a full travel plan. Returns structured JSON."""
    try:
        plan = await run_travel_agent(
            city=request.city,
            country=request.country,
            days=request.days,
            preferences=request.preferences or {},
        )
        return plan
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/plan/stream")
async def create_travel_plan_stream(request: TravelRequest):
    """SSE stream — sends progress updates then the final plan."""

    async def event_stream():
        async def send(event: str, data: dict):
            yield f"event: {event}\ndata: {json.dumps(data)}\n\n"

        try:
            async for chunk in send("progress", {"step": "weather", "message": "Checking weather..."}):
                yield chunk

            from app.tools.weather import get_weather
            weather = await get_weather(request.city, request.country)

            async for chunk in send("progress", {"step": "places", "message": "Finding restaurants & attractions..."}):
                yield chunk

            from app.tools.places import search_places, get_city_coordinates
            city_full = f"{request.city}, {request.country}"
            prefs = request.preferences or {}
            food_q = prefs.get("food_style", "popular local food")
            attr_q = prefs.get("attraction_style", "top tourist attractions")

            restaurants = await search_places(food_q, city_full, "restaurant", 12)
            attractions = await search_places(attr_q, city_full, "tourist_attraction", 12)

            async for chunk in send("progress", {"step": "planning", "message": "Claude is crafting your itinerary..."}):
                yield chunk

            from app.agents.travel_agent import run_travel_agent
            plan = await run_travel_agent(
                city=request.city,
                country=request.country,
                days=request.days,
                preferences=prefs,
            )

            async for chunk in send("done", {"plan": plan.model_dump()}):
                yield chunk

        except Exception as e:
            async for chunk in send("error", {"message": str(e)}):
                yield chunk

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/search/places")
async def search_places_endpoint(query: str, location: str, type: str = "restaurant"):
    """Direct place search for autocomplete / manual browsing."""
    results = await search_places(query, location, type, max_results=5)
    return {"results": results}


@router.get("/health")
async def health():
    return {"status": "ok"}
