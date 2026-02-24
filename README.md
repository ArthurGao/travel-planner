# TripCraft – AI Travel Planner

An AI-powered travel planner that generates 3-day itineraries with restaurants, attractions, and Google Maps integration. Built with **FastAPI + LangGraph + Claude** on the backend and **React + Vite + Tailwind** on the frontend.

---

## Architecture

```
User → React Frontend → FastAPI Backend
                            ├── LangGraph Agent
                            │     ├── Node 1: Fetch Weather (OpenWeather API)
                            │     ├── Node 2: Fetch Places (Google Places API)
                            │     └── Node 3: Plan Itinerary (Claude via Anthropic API)
                            └── SSE streaming response back to frontend
```

---

## Quick Start

### 1. Backend Setup

```bash
cd backend
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env and add your API keys (see below)

uvicorn app.main:app --reload --port 8000
```

API docs available at: http://localhost:8000/docs

### 2. Frontend Setup

```bash
cd frontend
npm install

cp .env.example .env
# Add VITE_GOOGLE_MAPS_API_KEY to .env

npm run dev
```

Open: http://localhost:5173

---

## API Keys Required

| Key | Where to get | Required? |
|-----|-------------|-----------|
| `ANTHROPIC_API_KEY` | https://console.anthropic.com | ✅ Yes |
| `GOOGLE_PLACES_API_KEY` | https://console.cloud.google.com | Optional (mock data fallback) |
| `VITE_GOOGLE_MAPS_API_KEY` | Same Google Cloud project | Optional (map won't display) |
| `OPENWEATHER_API_KEY` | https://openweathermap.org/api | Optional (static fallback) |

> **Note:** The app works without Google/OpenWeather keys using mock data. Only `ANTHROPIC_API_KEY` is strictly required.

### Google Cloud APIs to enable:
- Maps JavaScript API
- Places API
- Geocoding API
- Directions API

---

## Project Structure

```
travel-planner/
├── backend/
│   ├── app/
│   │   ├── agents/
│   │   │   └── travel_agent.py    # LangGraph graph definition
│   │   ├── api/
│   │   │   └── routes.py          # FastAPI endpoints
│   │   ├── models/
│   │   │   └── travel.py          # Pydantic models
│   │   ├── tools/
│   │   │   ├── places.py          # Google Places API wrapper
│   │   │   └── weather.py         # OpenWeather API wrapper
│   │   ├── config.py              # Settings via pydantic-settings
│   │   └── main.py                # FastAPI app
│   └── requirements.txt
└── frontend/
    └── src/
        ├── components/            # React UI components
        ├── hooks/
        │   └── useGoogleMap.ts    # Google Maps hook
        ├── pages/
        │   └── HomePage.tsx       # Main page
        ├── store/
        │   └── travelStore.ts     # Zustand state
        └── utils/
            └── api.ts             # API client with SSE streaming
```

---

## LangGraph Flow

```
[fetch_weather] → [fetch_places] → [plan_itinerary] → END
```

1. **fetch_weather** – Gets current weather for traveller context
2. **fetch_places** – Searches restaurants and attractions via Google Places
3. **plan_itinerary** – Claude receives structured place lists and outputs a JSON itinerary with daily schedule, optimized by proximity

---

## Extending the App

- **Add more days**: Change `days` in the request (currently supports 2–5)
- **Add hotel search**: Add a `search_hotels` node to the LangGraph graph
- **Add directions**: Use Google Directions API with day waypoints
- **Add mobile (React Native)**: The FastAPI backend is already CORS-ready; swap the frontend for Expo
- **Add auth + saved trips**: Add SQLite/PostgreSQL + JWT auth to the backend
