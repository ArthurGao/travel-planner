"""
Travel Planning Agent using LangGraph.

Graph flow:
  fetch_weather → fetch_places → plan_itinerary → END
"""

import json
from typing import Any, AsyncIterator
from langchain_anthropic import ChatAnthropic
from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.graph import StateGraph, END

from app.config import settings
from app.models.travel import TravelState, TravelPlan, DaySchedule, PlaceItem
from app.tools.places import search_places, get_city_coordinates
from app.tools.weather import get_weather


# ── LLM ─────────────────────────────────────────────────────────────────────

def get_llm():
    return ChatAnthropic(
        model="claude-sonnet-4-6",
        api_key=settings.anthropic_api_key,
        max_tokens=4096,
    )


# ── Node: fetch weather ──────────────────────────────────────────────────────

async def node_fetch_weather(state: dict) -> dict:
    weather = await get_weather(state["city"], state["country"])
    return {"weather_info": weather, "step": "weather_done"}


# ── Node: fetch places ───────────────────────────────────────────────────────

async def node_fetch_places(state: dict) -> dict:
    city_full = f"{state['city']}, {state['country']}"
    prefs = state.get("preferences", {})

    food_query = prefs.get("food_style", "popular local food")
    attraction_query = prefs.get("attraction_style", "top tourist attractions sightseeing")

    restaurants = await search_places(food_query, city_full, "restaurant", max_results=12)
    attractions = await search_places(attraction_query, city_full, "tourist_attraction", max_results=12)

    return {
        "raw_restaurants": restaurants,
        "raw_attractions": attractions,
        "step": "places_done",
    }


# ── Node: plan itinerary via Claude ─────────────────────────────────────────

async def node_plan_itinerary(state: dict) -> dict:
    llm = get_llm()

    days = state["days"]
    city = state["city"]
    country = state["country"]
    weather = state.get("weather_info", "")
    prefs = state.get("preferences", {})
    restaurants = state.get("raw_restaurants", [])
    attractions = state.get("raw_attractions", [])

    # Build concise representations for Claude
    rest_list = "\n".join(
        f"- {r['name']} | {r['address']} | Rating:{r.get('rating','N/A')} | Price:{'$'*(r.get('price_level') or 2)} | lat:{r['lat']},lng:{r['lng']}"
        for r in restaurants
    )
    attr_list = "\n".join(
        f"- {a['name']} | {a['address']} | Rating:{a.get('rating','N/A')} | lat:{a['lat']},lng:{a['lng']}"
        for a in attractions
    )

    system_prompt = """You are an expert travel planner. Given a list of restaurants and attractions for a city,
create a detailed day-by-day itinerary. You must respond ONLY with valid JSON matching the schema exactly.

Schema:
{
  "summary": "2-3 sentence overview",
  "tips": ["tip1", "tip2", "tip3"],
  "map_center": {"lat": float, "lng": float},
  "itinerary": [
    {
      "day": 1,
      "date_label": "Day 1 – Culture & Food",
      "morning": [{"name":"..","address":"..","lat":0.0,"lng":0.0,"description":"why visit","rating":4.5,"types":["attraction"]}],
      "lunch": {"name":"..","address":"..","lat":0.0,"lng":0.0,"description":"..","rating":4.5,"price_level":2,"types":["restaurant"]},
      "afternoon": [...],
      "dinner": {...},
      "notes": "Evening tip for this day"
    }
  ]
}

Rules:
- Select the BEST places from the provided lists (use exact names, addresses, and coordinates)
- Balance walking distances per day (group nearby places together)
- Each day should have 2-3 morning/afternoon attractions + lunch + dinner
- Tips should be practical (transport, etiquette, money, safety)
- map_center should be the geographic center of all selected places
"""

    user_msg = f"""Plan a {days}-day trip to {city}, {country}.

Weather: {weather}
User preferences: {json.dumps(prefs)}

Available restaurants:
{rest_list}

Available attractions:
{attr_list}

Create the itinerary JSON now."""

    response = await llm.ainvoke(
        [SystemMessage(content=system_prompt), HumanMessage(content=user_msg)]
    )

    raw = response.content.strip()
    # Strip markdown code fences if present
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]

    plan_data = json.loads(raw)

    # Build typed TravelPlan
    itinerary = []
    place_lookup = {r["name"]: r for r in restaurants + attractions}

    for day_data in plan_data.get("itinerary", []):
        def parse_place(p: dict) -> PlaceItem:
            # Merge with original data if available
            orig = place_lookup.get(p.get("name", ""), {})
            return PlaceItem(
                name=p.get("name", ""),
                address=p.get("address", orig.get("address", "")),
                lat=p.get("lat", orig.get("lat", 0)),
                lng=p.get("lng", orig.get("lng", 0)),
                rating=p.get("rating", orig.get("rating")),
                price_level=p.get("price_level", orig.get("price_level")),
                place_id=orig.get("place_id"),
                photo_url=orig.get("photo_url"),
                types=p.get("types", orig.get("types", [])),
                description=p.get("description", ""),
            )

        lunch_raw = day_data.get("lunch")
        dinner_raw = day_data.get("dinner")

        itinerary.append(
            DaySchedule(
                day=day_data["day"],
                date_label=day_data.get("date_label", f"Day {day_data['day']}"),
                morning=[parse_place(p) for p in day_data.get("morning", [])],
                lunch=parse_place(lunch_raw) if lunch_raw else None,
                afternoon=[parse_place(p) for p in day_data.get("afternoon", [])],
                dinner=parse_place(dinner_raw) if dinner_raw else None,
                notes=day_data.get("notes", ""),
            )
        )

    travel_plan = TravelPlan(
        city=city,
        country=country,
        days=days,
        itinerary=itinerary,
        summary=plan_data.get("summary", ""),
        tips=plan_data.get("tips", []),
        map_center=plan_data.get("map_center") or await get_city_coordinates(city, country),
    )

    return {"final_plan": travel_plan, "step": "done"}


# ── Build LangGraph ──────────────────────────────────────────────────────────

def build_graph():
    graph = StateGraph(dict)
    graph.add_node("fetch_weather", node_fetch_weather)
    graph.add_node("fetch_places", node_fetch_places)
    graph.add_node("plan_itinerary", node_plan_itinerary)

    graph.set_entry_point("fetch_weather")
    graph.add_edge("fetch_weather", "fetch_places")
    graph.add_edge("fetch_places", "plan_itinerary")
    graph.add_edge("plan_itinerary", END)

    return graph.compile()


travel_graph = build_graph()


# ── Public helper ────────────────────────────────────────────────────────────

async def run_travel_agent(
    city: str, country: str, days: int = 3, preferences: dict = {}
) -> TravelPlan:
    initial_state = {
        "city": city,
        "country": country,
        "days": days,
        "preferences": preferences,
        "weather_info": "",
        "raw_restaurants": [],
        "raw_attractions": [],
        "final_plan": None,
        "step": "init",
    }
    result = await travel_graph.ainvoke(initial_state)
    plan = result.get("final_plan")
    if plan is None:
        raise ValueError("Travel agent failed to produce a plan")
    return plan
