# TripCraft – Development Instruction Guide

> AI-powered travel planner · FastAPI + LangGraph + Claude + React + Vite

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [System Architecture](#2-system-architecture)
3. [Data Flow](#3-data-flow)
4. [Backend – Module by Module](#4-backend--module-by-module)
   - 4.1 [config.py](#41-configpy--configuration-center)
   - 4.2 [models/travel.py](#42-modelstravelpy--data-contracts)
   - 4.3 [tools/places.py](#43-toolsplacespy--google-places-wrapper)
   - 4.4 [tools/weather.py](#44-toolsweatherpy--weather-query)
   - 4.5 [agents/travel_agent.py](#45-agentstravel_agentpy--langgraph-core)
   - 4.6 [api/routes.py](#46-apiroutespy--http-interface)
   - 4.7 [main.py](#47-mainpy--fastapi-app-entry)
5. [Frontend – Module by Module](#5-frontend--module-by-module)
   - 5.1 [types.ts](#51-typests--type-contracts)
   - 5.2 [store/travelStore.ts](#52-storetravelstorets--global-state)
   - 5.3 [utils/api.ts](#53-utilsapits--api-client--sse-parser)
   - 5.4 [hooks/useGoogleMap.ts](#54-hooksusegooglemapsts--map-hook)
   - 5.5 [components/SearchForm.tsx](#55-componentssearchformtsx)
   - 5.6 [components/PlanningProgress.tsx](#56-componentsplanningprogresstsx)
   - 5.7 [components/PlaceCard.tsx](#57-componentsplacecardtsx)
   - 5.8 [components/DayItinerary.tsx](#58-componentsdayitinerarytsx)
   - 5.9 [components/MapView.tsx](#59-componentsmapviewtsx)
   - 5.10 [components/TipsPanel.tsx](#510-componentstipspaneltsx)
   - 5.11 [pages/HomePage.tsx](#511-pageshomepagetsx--main-page)
6. [Key Design Decisions](#6-key-design-decisions)
7. [API Key Setup](#7-api-key-setup)
8. [Local Development](#8-local-development)
9. [Extension Roadmap](#9-extension-roadmap)

---

## 1. Project Overview

TripCraft generates a day-by-day travel itinerary for any city in the world. The user specifies:
- Destination city and country
- Number of days (2–5)
- Food style and attraction preferences (optional)
- Budget level

The system fetches real weather and place data, then sends everything to Claude to produce a structured JSON itinerary. The frontend renders the itinerary as a schedule with Google Maps pin markers.

**Core principle:** The app must work without Google Maps or OpenWeather API keys (mock data fallback). Only `ANTHROPIC_API_KEY` is strictly required.

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser (React + Vite + Tailwind)                              │
│                                                                 │
│  SearchForm  →  PlanningProgress  →  DayItinerary + MapView     │
│       │                                      ▲                  │
│  Zustand Store ←────────────────── api.ts (SSE parser)          │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTP POST + SSE stream
┌──────────────────────────▼──────────────────────────────────────┐
│  FastAPI Backend                                                │
│                                                                 │
│  routes.py                                                      │
│    ├── POST /api/plan          (blocking, full response)        │
│    ├── POST /api/plan/stream   (SSE, real-time progress)        │
│    └── GET  /api/search/places (direct place search)           │
│                                                                 │
│  LangGraph Agent (travel_agent.py)                              │
│    ├── Node 1: node_fetch_weather  → OpenWeather API           │
│    ├── Node 2: node_fetch_places   → Google Places API         │
│    └── Node 3: node_plan_itinerary → Anthropic Claude API      │
│                                                                 │
│  Shared State Dict flows through all nodes (merge, not replace) │
└─────────────────────────────────────────────────────────────────┘
```

**Technology choices:**

| Layer | Technology | Why |
|-------|-----------|-----|
| Backend framework | FastAPI | Async-native, auto OpenAPI docs, Pydantic integration |
| Agent orchestration | LangGraph | Explicit node/edge graph, easy to extend, supports cycles |
| LLM | Claude via langchain-anthropic | Best instruction-following for structured JSON output |
| Frontend build | Vite + React 18 | Fast HMR, TypeScript support, small bundle |
| Styling | Tailwind CSS | Utility-first, consistent spacing and responsive design |
| State management | Zustand | Simple API, no boilerplate, works without providers |
| Maps SDK | @googlemaps/js-api-loader | Lazy-loads Maps JS, avoids SSR issues |

---

## 3. Data Flow

### Request lifecycle (streaming path)

```
User submits form
    │
    ▼
frontend: generatePlanStream(request) in api.ts
    │  POST /api/plan/stream
    ▼
backend: routes.py → create_travel_plan_stream()
    │  Starts async generator, begins yielding SSE events
    ▼
SSE event: { step: "weather", message: "Checking weather..." }
    │  frontend: store.setStep("weather", message) → PlanningProgress re-renders
    ▼
node_fetch_weather() runs → get_weather() → OpenWeather API (or mock)
    │
SSE event: { step: "places", message: "Finding restaurants..." }
    │  frontend: store.setStep("places", message)
    ▼
node_fetch_places() runs → search_places() x2 → Google Places API (or mock)
    │
SSE event: { step: "planning", message: "Claude is crafting your itinerary..." }
    │  frontend: store.setStep("planning", message)
    ▼
node_plan_itinerary() runs → Claude API → parses JSON → builds TravelPlan
    │
SSE event: { plan: TravelPlan }
    │  frontend: store.setPlan(plan) → HomePage renders DayItinerary + MapView
    ▼
User sees full itinerary with map markers
```

### LangGraph state merging

Each node receives the **full** state dict and returns only the fields it modifies. LangGraph merges the returned partial dict into the current state — it does NOT replace the whole state.

```
Initial state:
{ city, country, days, preferences, weather_info="", raw_restaurants=[], ... }

After node_fetch_weather:
{ city, country, days, preferences, weather_info="Sunny 22°C", ... }  ← merged

After node_fetch_places:
{ ..., weather_info="Sunny 22°C", raw_restaurants=[...12 items], raw_attractions=[...12 items] }

After node_plan_itinerary:
{ ..., final_plan=TravelPlan(...), step="done" }
```

---

## 4. Backend – Module by Module

### 4.1 `config.py` — Configuration Center

**Purpose:** Single source of truth for all environment variables.

```python
class Settings(BaseSettings):
    anthropic_api_key: str = ""
    google_places_api_key: str = ""
    openweather_api_key: str = ""
    cors_origins: str = "http://localhost:3000,http://localhost:5173"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",")]

    class Config:
        env_file = ".env"
        extra = "ignore"
```

**Design points:**
- `BaseSettings` auto-reads from `.env` file AND real environment variables. Real env vars take priority over `.env` (important for Docker / CI).
- All keys default to `""` so the app starts without crashing — modules check `if not settings.key` and fall back to mock data.
- `cors_origins` stored as comma-separated string (single env var) and split into list via property. This avoids the `JSON_LIST` awkwardness in environment variables.
- `extra = "ignore"` prevents Pydantic from crashing if unknown vars are in `.env`.

**Extension:** Add new API keys here first, then reference `settings.new_key` in tools.

---

### 4.2 `models/travel.py` — Data Contracts

**Purpose:** Define the shape of data at every stage of the pipeline.

#### Model hierarchy

```
TravelRequest          ← what the user sends IN
    │
    ▼
TravelState            ← LangGraph's shared blackboard (mutable)
    │
    ▼
TravelPlan             ← final structured output
  └── DaySchedule[]    ← one per day
        └── PlaceItem  ← individual restaurant or attraction
```

#### Key models explained

**TravelRequest** — Input validation. `preferences` is a free dict so the frontend can evolve fields without a backend schema change:
```python
class TravelRequest(BaseModel):
    city: str
    country: str
    days: int = 3
    preferences: Optional[dict] = {}
```

**TravelState** — The "shared blackboard" passed between LangGraph nodes. Includes fields for every stage so each node can read what it needs:
```python
class TravelState(BaseModel):
    city: str = ""
    weather_info: str = ""          # set by node_fetch_weather
    raw_restaurants: List[Any] = [] # set by node_fetch_places
    raw_attractions: List[Any] = [] # set by node_fetch_places
    final_plan: Optional[TravelPlan] = None  # set by node_plan_itinerary
    step: str = "init"              # tracks current progress
```

**PlaceItem** — Common model for both restaurants and attractions. `place_id` is Google's unique ID (used for future detail fetching). `description` is Claude-generated, not from Google:
```python
class PlaceItem(BaseModel):
    name: str
    address: str
    lat: float
    lng: float
    rating: Optional[float] = None
    price_level: Optional[int] = None  # 1–4, maps to $/$$/$$$/$$$$
    place_id: Optional[str] = None
    photo_url: Optional[str] = None
    types: Optional[List[str]] = []
    description: Optional[str] = None  # Claude's "why visit" text
```

**Rule:** When modifying backend models, always update `src/types.ts` in the frontend to match. They are the contract between the two sides.

---

### 4.3 `tools/places.py` — Google Places Wrapper

**Purpose:** Search restaurants and attractions; fall back to mock data when no API key.

#### Main function signature

```python
async def search_places(
    query: str,        # e.g. "popular local food"
    location: str,     # e.g. "Tokyo, Japan"
    place_type: str,   # "restaurant" | "tourist_attraction"
    max_results: int,  # typically 12
) -> List[Dict[str, Any]]
```

#### Real API path

Uses Google Places **Text Search** (not Nearby Search) because `query` can be semantic ("hidden gems near old town"), which text search handles better than coordinate-based nearby search.

Photo URLs are constructed inline from `photo_reference` — this avoids an extra round-trip and the frontend can display images without additional API calls:
```python
photo_url = (
    f"{PLACES_BASE_URL}/photo?maxwidth=400"
    f"&photoreference={ref}&key={settings.google_places_api_key}"
)
```

#### Mock data path

`_mock_places()` generates realistic-looking fake data with plausible coordinates around Tokyo (used as default). When building for a real launch, replace this with a local Places cache or a free alternative like Foursquare.

#### `get_city_coordinates()`

Used as a fallback for `map_center` when Claude doesn't return one. Calls the Geocoding API to convert "Paris, France" → `{lat: 48.85, lng: 2.35}`.

---

### 4.4 `tools/weather.py` — Weather Query

**Purpose:** Provide weather context to Claude for itinerary planning.

**Critical design decision — return natural language, not JSON:**

```python
# ✅ Correct — Claude consumes this directly in a prompt
return f"Current weather in {city}: Partly cloudy, 18°C"

# ❌ Wrong — wastes tokens on serialization Claude has to parse back
return {"condition": "partly_cloudy", "temp_celsius": 18}
```

Claude reads natural language natively. Structured data here would cost more tokens with no benefit. The weather string is inserted verbatim into the planning prompt.

**Failure handling:** Wraps the API call in `try/except` and returns a generic fallback string so the planning node is never blocked by a weather API failure.

---

### 4.5 `agents/travel_agent.py` — LangGraph Core

**Purpose:** Define and compile the travel planning agent graph.

#### The three node functions

Every node follows this contract:
- **Input:** full `state` dict (read-only, use `state["field"]` to access)
- **Output:** partial dict containing only the fields this node updates
- LangGraph merges output into state before passing to next node

**node_fetch_weather:**
```python
async def node_fetch_weather(state: dict) -> dict:
    weather = await get_weather(state["city"], state["country"])
    return {"weather_info": weather, "step": "weather_done"}
```

**node_fetch_places:**
```python
async def node_fetch_places(state: dict) -> dict:
    # Note: these two search_places calls run sequentially.
    # To run them in parallel, use asyncio.gather():
    # restaurants, attractions = await asyncio.gather(
    #     search_places(food_q, city_full, "restaurant", 12),
    #     search_places(attr_q, city_full, "tourist_attraction", 12),
    # )
    restaurants = await search_places(food_q, city_full, "restaurant", 12)
    attractions = await search_places(attr_q, city_full, "tourist_attraction", 12)
    return {"raw_restaurants": restaurants, "raw_attractions": attractions, "step": "places_done"}
```

**node_plan_itinerary — the most complex node:**

This node has four responsibilities:
1. Format Places data as pipe-delimited text (token-efficient for Claude)
2. Build system prompt with JSON schema and business rules
3. Call Claude and parse the JSON response
4. Re-merge Place API metadata (photo URLs, place IDs) that Claude doesn't know

```python
# Step 1: Token-efficient formatting for Claude
rest_list = "\n".join(
    f"- {r['name']} | {r['address']} | Rating:{r.get('rating')} | lat:{r['lat']},lng:{r['lng']}"
    for r in restaurants
)
# Pipe-delimited is ~40% fewer tokens than equivalent JSON array
```

```python
# Step 2: System prompt structure
system_prompt = """
You are an expert travel planner.
Respond ONLY with valid JSON matching this schema exactly: { ... }

Rules:
- Select the BEST places from the provided lists
  (use exact names, addresses, and coordinates from the list)
- Balance walking distances per day (group nearby places)
- Each day: 2–3 morning/afternoon attractions + lunch + dinner
- Tips should be practical (transport, etiquette, money, safety)
"""
```

```python
# Step 3: Strip markdown fences before parsing
raw = response.content.strip()
if raw.startswith("```"):
    raw = raw.split("```")[1]
    if raw.startswith("json"):
        raw = raw[4:]
plan_data = json.loads(raw)
```

```python
# Step 4: Re-merge metadata Claude doesn't have
place_lookup = {r["name"]: r for r in restaurants + attractions}
# When building each PlaceItem, merge Claude's description with
# the original photo_url and place_id from place_lookup
```

#### Graph definition

```python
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
```

The graph is compiled once at module load time (not per-request). `compile()` validates the graph topology and optimizes the execution plan.

**Adding conditional logic** (example — future extension):
```python
# Route to "indoor_attractions" node if weather is bad
graph.add_conditional_edges(
    "fetch_weather",
    lambda state: "bad_weather" if "rain" in state["weather_info"].lower() else "fetch_places",
    {"bad_weather": "fetch_indoor_places", "fetch_places": "fetch_places"}
)
```

---

### 4.6 `api/routes.py` — HTTP Interface

**Purpose:** Expose the agent as HTTP endpoints, handle streaming.

#### Endpoint 1: POST `/api/plan` (blocking)

```python
@router.post("/plan", response_model=TravelPlan)
async def create_travel_plan(request: TravelRequest):
    plan = await run_travel_agent(
        city=request.city, country=request.country,
        days=request.days, preferences=request.preferences or {}
    )
    return plan
```

Returns only after the full plan is ready. Good for testing with `curl` or Swagger UI. Not recommended for production UX (20–40 second wait with no feedback).

#### Endpoint 2: POST `/api/plan/stream` (SSE)

**SSE format** — every yielded string must follow this exact format:
```
event: <event_name>\ndata: <json_string>\n\n
```
Note the **double newline** at the end — this is the SSE message delimiter.

```python
async def event_stream():
    async def send(event: str, data: dict):
        yield f"event: {event}\ndata: {json.dumps(data)}\n\n"

    # Each step: yield progress → do work → yield next progress
    async for chunk in send("progress", {"step": "weather", "message": "..."}):
        yield chunk
    weather = await get_weather(...)

    async for chunk in send("progress", {"step": "places", "message": "..."}):
        yield chunk
    restaurants = await search_places(...)

    async for chunk in send("progress", {"step": "planning", "message": "..."}):
        yield chunk
    plan = await run_travel_agent(...)

    async for chunk in send("done", {"plan": plan.model_dump()}):
        yield chunk

return StreamingResponse(
    event_stream(),
    media_type="text/event-stream",
    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
)
```

`X-Accel-Buffering: no` disables Nginx buffering — critical for SSE to work behind a reverse proxy.

#### Endpoint 3: GET `/api/search/places`

Direct pass-through to `search_places()`. Useful for autocomplete or "search more" features. Not used by the main flow.

---

### 4.7 `main.py` — FastAPI App Entry

```python
app = FastAPI(title="Travel Planner API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
```

**CORS** must list all origins the frontend runs on. In development: `http://localhost:5173`. In production: replace with your actual domain. Wildcards (`*`) cannot be used with `allow_credentials=True`.

---

## 5. Frontend – Module by Module

### 5.1 `types.ts` — Type Contracts

**Purpose:** Mirror the backend Pydantic models exactly. This file is the frontend's "source of truth" for all data shapes.

```typescript
interface PlaceItem {
    name: string; address: string; lat: number; lng: number
    rating?: number; price_level?: number
    place_id?: string; photo_url?: string
    types?: string[]; description?: string
}

interface DaySchedule {
    day: number; date_label: string
    morning: PlaceItem[]; lunch?: PlaceItem
    afternoon: PlaceItem[]; dinner?: PlaceItem
    notes: string
}

interface TravelPlan {
    city: string; country: string; days: number
    itinerary: DaySchedule[]; summary: string; tips: string[]
    map_center?: { lat: number; lng: number }
}

type PlanStep = 'idle' | 'weather' | 'places' | 'planning' | 'done' | 'error'
```

**`PlanStep` union type** drives the entire frontend state machine. Every UI state has exactly one `PlanStep` value.

**Rule:** When you add a field to a backend Pydantic model, add it here too. TypeScript will then show compile errors everywhere the new field should be used.

---

### 5.2 `store/travelStore.ts` — Global State

**Purpose:** Single shared state for the whole application, accessible from any component without prop drilling.

```typescript
interface TravelStore {
    plan: TravelPlan | null      // null until generation completes
    step: PlanStep               // drives which UI section is visible
    stepMessage: string          // human-readable progress text
    error: string | null
    selectedDay: number          // 1-indexed, controls DayItinerary + MapView
    selectedPlace: string | null // place_id of a focused marker

    // Actions
    setPlan: (plan: TravelPlan) => void
    setStep: (step: PlanStep, message?: string) => void
    setError: (error: string) => void
    setSelectedDay: (day: number) => void
    setSelectedPlace: (placeId: string | null) => void
    reset: () => void
}
```

**`selectedDay` is the key linking piece.** When a user clicks "Day 2" tab:
1. `setSelectedDay(2)` is called → store updates
2. `DayItinerary` re-renders with Day 2 data
3. `MapView` `useEffect` fires because `day` prop changed → clears markers, adds Day 2 markers, calls `fitMarkers()`

This reactive chain means the map always reflects the currently viewed day without any explicit map-update code in the tab click handler.

**Why Zustand over Redux / Context:**
- No `Provider` wrapper needed — any component calls `useTravelStore()` directly
- No action creators or reducers — mutations are defined inline in the store
- Tiny bundle size (~1KB)
- Selector-based subscriptions — components only re-render when their specific slice changes

---

### 5.3 `utils/api.ts` — API Client + SSE Parser

**Purpose:** Abstract all HTTP communication and SSE parsing from UI components.

#### Why NOT use `EventSource`

`EventSource` is the native browser SSE API, but it only supports GET requests. Our streaming endpoint needs POST (to send the `TravelRequest` body). We must use `fetch` + manual `ReadableStream` parsing instead.

#### SSE parsing implementation

```typescript
export async function generatePlanStream(
    request: TravelRequest,
    onStep: (step: PlanStep, message: string) => void,
    onDone: (plan: TravelPlan) => void,
    onError: (msg: string) => void,
): Promise<void> {
    const res = await fetch(`${API_URL}/api/plan/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
    })

    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''    // ← accumulates partial chunks

    while (true) {
        const { done, value } = await reader.read()
        if (done) break

        // stream: true handles multi-byte UTF-8 characters split across chunks
        buffer += decoder.decode(value, { stream: true })

        // Split on newlines but keep the last partial line in buffer
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
            if (line.startsWith('data: ')) {
                const data = JSON.parse(line.slice(6))
                if (data.step)  onStep(data.step as PlanStep, data.message || '')
                if (data.plan)  onDone(data.plan as TravelPlan)
                if (data.message && !data.plan && !data.step) onError(data.message)
            }
        }
    }
}
```

**Buffer logic is critical:** Network chunks don't align with SSE message boundaries. A single `read()` may contain half a message, or multiple messages. The `buffer` variable holds incomplete lines across reads. `lines.pop()` keeps the last (possibly incomplete) line in the buffer for the next iteration.

---

### 5.4 `hooks/useGoogleMap.ts` — Map Hook

**Purpose:** Encapsulate all Google Maps imperative API calls behind a clean React hook interface.

#### Why `useRef` not `useState` for map instances

```typescript
const mapRef = useRef<google.maps.Map | null>(null)
const markersRef = useRef<google.maps.Marker[]>([])
```

Google Maps operates imperatively (`.setCenter()`, `.setZoom()`, marker `.setMap(null)`). Storing the map instance in `useState` would cause the component to re-render every time the ref changes, which would destroy and recreate the map DOM element. `useRef` holds the value between renders without triggering re-renders.

#### Returned API

```typescript
return {
    mapRef,          // access the raw map instance if needed
    loaded,          // boolean — SDK fully loaded and map initialized
    error,           // string | null — set when API key is missing
    clearMarkers,    // remove all markers from map
    addMarkers,      // (places, category) → add colored numbered markers
    centerMap,       // (lat, lng, zoom?) → pan to coordinates
    fitMarkers,      // auto-zoom to fit all current markers in view
}
```

#### Marker design

Markers use `google.maps.SymbolPath.CIRCLE` with colored fill:
- Blue (`#3b82f6`) for attractions
- Orange (`#f97316`) for restaurants

Numbered labels (1, 2, 3...) correspond to the order in the day schedule, making it easy to follow the route on the map.

Each marker gets an `InfoWindow` with name, address, rating, and Claude's description. The info window opens on click.

#### `fitMarkers()` implementation

```typescript
function fitMarkers() {
    const bounds = new google.maps.LatLngBounds()
    markersRef.current.forEach(m => {
        const pos = m.getPosition()
        if (pos) bounds.extend(pos)
    })
    mapRef.current.fitBounds(bounds, 60)  // 60px padding
}
```

`LatLngBounds` calculates the minimum bounding box around all markers. `fitBounds` pans and zooms to show all markers with padding. This runs automatically whenever the selected day changes.

---

### 5.5 `components/SearchForm.tsx`

**Purpose:** Collect all trip parameters from the user.

**State is local** — `useState` for each field. Only the final assembled `TravelRequest` goes to the store (via `onSubmit` callback). This keeps form state isolated and avoids polluting global state with in-progress input.

**Button grid for days/budget** instead of `<select>` — provides faster interaction and clearer visual feedback about current selection:
```tsx
{[2, 3, 4, 5].map(d => (
    <button
        type="button"
        onClick={() => setDays(d)}
        className={days === d ? 'bg-blue-600 text-white' : 'bg-white text-gray-600'}
    >
        {d} days
    </button>
))}
```

**Disable submit** when `city` or `country` is empty, and while `loading`:
```tsx
<button disabled={loading || !city || !country}>
```

---

### 5.6 `components/PlanningProgress.tsx`

**Purpose:** Show real-time step feedback while the agent runs.

Uses a `STEPS` array with a hardcoded order to determine which steps are "done", "active", or "pending":

```typescript
const ORDER: PlanStep[] = ['weather', 'places', 'planning', 'done']
const currentIdx = ORDER.indexOf(step)

// For each step:
const done = idx < currentIdx    // green checkmark
const active = s.key === step    // animated dots
// else: gray (not started)
```

Animated bouncing dots for the active step use CSS `animation-delay` to create a staggered wave effect:
```tsx
{[0, 1, 2].map(i => (
    <span
        className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce"
        style={{ animationDelay: `${i * 0.15}s` }}
    />
))}
```

---

### 5.7 `components/PlaceCard.tsx`

**Purpose:** Display a single place (restaurant or attraction) as a card.

**Photo fallback:** If `photo_url` is null, shows a blue-to-indigo gradient instead of a broken image placeholder:
```tsx
<div className={`h-24 ${place.photo_url ? '' : 'bg-gradient-to-br from-blue-400 to-indigo-500'}`}>
    {place.photo_url && <img src={place.photo_url} />}
</div>
```

**`price_level` → dollar signs:** `'$'.repeat(place.price_level)` converts Google's 1–4 number to `$` / `$$` / `$$$` / `$$$$`.

**`onClick` is optional** — when provided, the card gets hover styles and pointer cursor. Cards in `DayItinerary` pass an `onClick` that centers the map on that place.

---

### 5.8 `components/DayItinerary.tsx`

**Purpose:** Render one day's schedule in four sections: Morning → Lunch → Afternoon → Dinner.

Each section only renders if it has data:
```tsx
{day.morning.length > 0 && <section>...</section>}
{day.lunch && <section>...</section>}
```

Section icons (Sun, Coffee, Sunset, UtensilsCrossed) provide visual rhythm and help users quickly scan the day structure.

The `onPlaceClick` prop is forwarded to each `PlaceCard`. Clicking any card calls:
```tsx
onPlaceClick(place.lat, place.lng, place.name)
```

...which bubbles up to `HomePage.tsx`, sets `mapFocus` state, and passes it to `MapView` as the new `mapCenter`.

Day notes appear in a blue info box at the bottom — Claude generates these as practical tips specific to that day's activities.

---

### 5.9 `components/MapView.tsx`

**Purpose:** Render Google Map and manage markers reactively based on selected day.

**Two `useEffect` hooks with different responsibilities:**

```tsx
// Effect 1: Re-populate markers when the selected day changes
useEffect(() => {
    if (!loaded || !day) return
    clearMarkers()
    addMarkers([...day.morning, ...day.afternoon], 'attraction')
    addMarkers([day.lunch, day.dinner].filter(Boolean), 'restaurant')
    fitMarkers()
}, [loaded, day])   // ← triggers on day switch

// Effect 2: Pan to a specific place when user clicks a card
useEffect(() => {
    if (loaded && mapCenter) centerMap(mapCenter.lat, mapCenter.lng, 15)
}, [loaded, mapCenter])   // ← triggers on card click
```

**Three UI states:**
1. `!loaded && !error` → spinner (SDK still loading)
2. `error` → friendly error overlay explaining the missing API key
3. `loaded && !error` → map + legend

The legend (blue = Attraction, orange = Food) is absolutely positioned over the map bottom-left.

---

### 5.10 `components/TipsPanel.tsx`

**Purpose:** Display the AI-generated trip summary and practical tips.

Renders the `summary` paragraph followed by a bulleted list of `tips`. Both come from Claude's JSON output, not from Google data.

Uses a subtle blue gradient background to visually distinguish this "AI commentary" section from the data-driven place cards.

---

### 5.11 `pages/HomePage.tsx` — Main Page

**Purpose:** Orchestrate all components based on current state machine step.

#### State machine rendering

```tsx
{step === 'idle' && <SearchForm />}

{['weather', 'places', 'planning'].includes(step) && <PlanningProgress />}

{step === 'error' && <ErrorView />}

{plan && step === 'done' && (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3">   {/* Scrollable itinerary */}
            <TipsPanel />
            <DayTabs />
            <DayItinerary onPlaceClick={...} />
        </div>
        <div className="lg:col-span-2 sticky top-6">  {/* Sticky map */}
            <MapView />
        </div>
    </div>
)}
```

#### Map–itinerary linking

```tsx
const [mapFocus, setMapFocus] = useState<{ lat: number; lng: number } | null>(null)

// Passed to DayItinerary → PlaceCard onClick
const handlePlaceClick = (lat: number, lng: number) => {
    setMapFocus({ lat, lng })
}

// Passed to MapView → triggers centerMap() effect
<MapView day={currentDay} mapCenter={mapFocus || plan.map_center} />
```

`mapFocus` is local state (not in Zustand) because it only affects this page's layout — no other component needs it.

#### Sticky map layout

```tsx
<div className="sticky top-6 h-[600px]">
    <MapView />
</div>
```

`sticky top-6` keeps the map fixed relative to the viewport as the user scrolls through the day schedule. The `h-[600px]` fixed height prevents the map from collapsing.

#### New trip button

```tsx
{plan && (
    <button onClick={reset} className="ml-auto ...">
        <RotateCcw size={14} /> New trip
    </button>
)}
```

`reset()` from the store sets `plan = null`, `step = 'idle'`, clearing the UI back to the search form.

---

## 6. Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Streaming protocol | SSE over WebSocket | Unidirectional push is sufficient; simpler than WS; no upgrade handshake; works through proxies |
| POST + manual SSE parsing | `fetch` + `ReadableStream` | `EventSource` only supports GET; we need POST to send request body |
| Weather format to Claude | Natural language string | Saves ~30 tokens vs JSON; Claude processes prose more reliably than structured data for this use case |
| Places format to Claude | Pipe-delimited text | ~40% fewer tokens than JSON array; Claude instruction-follows equally well |
| Map instance storage | `useRef` | Imperative API; must not trigger re-renders on instance change |
| State management | Zustand | No Provider; no boilerplate; component-level subscriptions |
| Fallback data | Mock places + static weather | App is demonstrable without any external API keys |
| Single compiled graph | Module-level `travel_graph` | Graph compilation is expensive; done once at startup not per request |
| Partial node returns | Dict merge not replace | Nodes are decoupled; each only owns its output fields |

---

## 7. API Key Setup

### Required

| Key | Where to get |
|-----|-------------|
| `ANTHROPIC_API_KEY` | https://console.anthropic.com → API Keys |

### Optional (app works with mocks without these)

| Key | Where to get | Enables |
|-----|-------------|---------|
| `GOOGLE_PLACES_API_KEY` | https://console.cloud.google.com | Real restaurant/attraction data |
| `VITE_GOOGLE_MAPS_API_KEY` | Same Google Cloud project | Interactive map |
| `OPENWEATHER_API_KEY` | https://openweathermap.org/api | Real weather data |

### Google Cloud APIs to enable (all in same project)

1. Maps JavaScript API
2. Places API
3. Geocoding API
4. Directions API (for future route lines)

**Note:** `GOOGLE_PLACES_API_KEY` (backend) and `VITE_GOOGLE_MAPS_API_KEY` (frontend) can be the same key, but it's better practice to use separate keys with separate API restrictions.

---

## 8. Local Development

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env → add ANTHROPIC_API_KEY at minimum
uvicorn app.main:app --reload --port 8000
```

- API docs (Swagger): http://localhost:8000/docs
- Health check: http://localhost:8000/api/health

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
# Add VITE_GOOGLE_MAPS_API_KEY if you have one
npm run dev
```

- App: http://localhost:5173
- Vite proxies `/api/*` → `http://localhost:8000` (configured in `vite.config.ts`)

### With Docker

```bash
# Copy and fill both .env files first
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

docker-compose up --build
```

---

## 9. Extension Roadmap

### Parallel place fetching (quick win)

In `node_fetch_places`, fetch restaurants and attractions simultaneously:

```python
import asyncio

restaurants, attractions = await asyncio.gather(
    search_places(food_q, city_full, "restaurant", 12),
    search_places(attr_q, city_full, "tourist_attraction", 12),
)
```

Reduces node execution time by ~50%.

### Add driving directions between stops

After `node_plan_itinerary`, add a `node_fetch_directions` node that calls Google Directions API with the day's waypoints and returns a polyline to overlay on the map.

### Add hotel recommendations

Add a `node_fetch_hotels` step to the graph (runs in parallel with `node_fetch_places`), then pass hotel data to Claude as a fourth data source in the planning prompt.

### Save and share trips

Add a `POST /api/trips` endpoint backed by SQLite (via SQLAlchemy) that stores serialized `TravelPlan` JSON with a short UUID. Add a `GET /api/trips/:id` endpoint. Frontend adds a "Share" button that copies the link.

### React Native / mobile

The FastAPI backend is fully API-compatible with any client. Create an Expo React Native app that imports the same `types.ts` and a React Native-compatible version of `api.ts`. Replace `useGoogleMap` with `react-native-maps`.

### Conditional weather routing in LangGraph

```python
def weather_router(state: dict) -> str:
    if "rain" in state["weather_info"].lower():
        return "fetch_indoor_places"
    return "fetch_places"

graph.add_conditional_edges("fetch_weather", weather_router, {
    "fetch_indoor_places": "fetch_indoor_places",
    "fetch_places": "fetch_places",
})
```

### Regenerate a single day

Add a `POST /api/plan/regenerate-day` endpoint that accepts the existing plan + a day number, and re-runs only `node_plan_itinerary` with an instruction to replace that specific day. Pass the existing `raw_restaurants` and `raw_attractions` from the original plan to avoid re-fetching.