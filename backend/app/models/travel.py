from pydantic import BaseModel
from typing import List, Optional, Any


class TravelRequest(BaseModel):
    city: str
    country: str
    days: int = 3
    preferences: Optional[dict] = {}
    # e.g. {"food": ["local", "seafood"], "attractions": ["museums", "nature"], "budget": "mid-range"}


class PlaceItem(BaseModel):
    name: str
    address: str
    lat: float
    lng: float
    rating: Optional[float] = None
    price_level: Optional[int] = None
    place_id: Optional[str] = None
    photo_url: Optional[str] = None
    types: Optional[List[str]] = []
    opening_hours: Optional[str] = None
    description: Optional[str] = None


class DaySchedule(BaseModel):
    day: int
    date_label: str  # e.g. "Day 1 - Morning to Evening"
    morning: List[PlaceItem] = []
    lunch: Optional[PlaceItem] = None
    afternoon: List[PlaceItem] = []
    dinner: Optional[PlaceItem] = None
    notes: str = ""


class TravelPlan(BaseModel):
    city: str
    country: str
    days: int
    itinerary: List[DaySchedule] = []
    summary: str = ""
    tips: List[str] = []
    map_center: Optional[dict] = None  # {lat, lng}


class TravelState(BaseModel):
    """LangGraph state"""
    city: str = ""
    country: str = ""
    days: int = 3
    preferences: dict = {}
    weather_info: str = ""
    raw_restaurants: List[Any] = []
    raw_attractions: List[Any] = []
    optimized_itinerary: List[Any] = []
    final_plan: Optional[TravelPlan] = None
    error: Optional[str] = None
    step: str = "init"
