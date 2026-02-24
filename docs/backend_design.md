# TripCraft v2 — Backend Design

> FastAPI + LangGraph + Claude + PostgreSQL + pgvector + JWT/OAuth

---

## Table of Contents

1. [Overview](#1-overview)
2. [Architecture](#2-architecture)
3. [Project Structure](#3-project-structure)
4. [Configuration & Environment](#4-configuration--environment)
5. [Authentication System](#5-authentication-system)
6. [API Endpoints](#6-api-endpoints)
7. [LangGraph Agent Pipeline (Enhanced)](#7-langgraph-agent-pipeline-enhanced)
8. [RAG Engine](#8-rag-engine)
9. [Recommendation System](#9-recommendation-system)
10. [Database Access Layer](#10-database-access-layer)
11. [Background Jobs](#11-background-jobs)
12. [Push Notifications](#12-push-notifications)
13. [Error Handling](#13-error-handling)
14. [Rate Limiting & Security](#14-rate-limiting--security)
15. [Testing Strategy](#15-testing-strategy)
16. [Deployment](#16-deployment)

---

## 1. Overview

The v2 backend evolves from a stateless, single-use API into a persistent, user-aware service.

### Key Additions

| Area | v1 | v2 |
|------|-----|-----|
| State | Stateless (no DB) | PostgreSQL + pgvector |
| Auth | None | JWT + Google/Apple OAuth |
| LLM context | Places + weather only | + user history via RAG |
| Responses | One-shot, ephemeral | Saved, shareable, editable |
| Background work | None | Cron jobs for reminders, recommendation generation |
| Notifications | None | Push via Expo Push API |

---

## 2. Architecture

```
┌────────────────────────────────────────────────────────────────┐
│  Clients (Web + Mobile)                                        │
└──────────────────────────┬─────────────────────────────────────┘
                           │ HTTPS
┌──────────────────────────▼─────────────────────────────────────┐
│  FastAPI Backend                                               │
│                                                                │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐  │
│  │ Auth     │  │ Trip     │  │ User     │  │ Explore      │  │
│  │ Routes   │  │ Routes   │  │ Routes   │  │ Routes       │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────┬───────┘  │
│       │              │              │               │          │
│  ┌────▼──────────────▼──────────────▼───────────────▼───────┐ │
│  │  Service Layer                                            │ │
│  │  ├── AuthService      (JWT, OAuth, token refresh)         │ │
│  │  ├── TripService      (CRUD, sharing, regeneration)       │ │
│  │  ├── UserService      (profile, preferences, stats)       │ │
│  │  ├── RAGService       (embedding, retrieval)              │ │
│  │  └── RecommendationService (destination suggestions)      │ │
│  └────┬──────────────┬──────────────┬───────────────────────┘ │
│       │              │              │                          │
│  ┌────▼────┐   ┌─────▼─────┐  ┌────▼─────────────┐           │
│  │LangGraph│   │ Database  │  │ External APIs    │           │
│  │ Agent   │   │ (PG +     │  │ ├── Anthropic    │           │
│  │Pipeline │   │  pgvector)│  │ ├── Google Places│           │
│  └─────────┘   └───────────┘  │ ├── OpenWeather  │           │
│                               │ ├── Voyage (emb) │           │
│                               │ └── Expo Push    │           │
│                               └──────────────────┘           │
│                                                                │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │  Background Workers (APScheduler)                         │ │
│  │  ├── Trip reminder notifications                          │ │
│  │  ├── Weekly recommendation generation                     │ │
│  │  └── Embedding generation for saved trips                 │ │
│  └──────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────┘
```

### Layered Architecture

```
Routes  (api/)        → HTTP handling, request validation, response formatting
  ↓
Services (services/)  → Business logic, orchestration, authorization checks
  ↓
Repositories (db/)    → Database queries, ORM operations
  ↓
Database (PostgreSQL) → Persistent storage
```

**Rule:** Routes never access the database directly. Services never construct raw SQL. Repositories never raise HTTP exceptions.

---

## 3. Project Structure

```
backend/
├── app/
│   ├── main.py                  # FastAPI app, middleware, lifespan events
│   ├── config.py                # Pydantic Settings (expanded)
│   ├── dependencies.py          # Dependency injection (db session, current user)
│   │
│   ├── models/                  # Pydantic schemas (request/response)
│   │   ├── travel.py            # TravelRequest, TravelPlan, TravelState (from v1)
│   │   ├── user.py              # UserCreate, UserResponse, UserUpdate
│   │   ├── auth.py              # TokenResponse, LoginRequest, OAuthCallback
│   │   └── trip.py              # TripCreate, TripResponse, TripListResponse
│   │
│   ├── db/                      # Database layer
│   │   ├── engine.py            # Async SQLAlchemy engine + session factory
│   │   ├── base.py              # Declarative base
│   │   ├── orm/                 # ORM models
│   │   │   ├── user.py          # User table
│   │   │   ├── trip.py          # Trip table
│   │   │   ├── push_token.py    # PushToken table
│   │   │   └── embedding.py     # Embedding table (pgvector)
│   │   ├── repositories/
│   │   │   ├── user_repo.py     # User CRUD
│   │   │   ├── trip_repo.py     # Trip CRUD, sharing, pagination
│   │   │   └── embedding_repo.py # Vector similarity search
│   │   └── migrations/          # Alembic
│   │       ├── env.py
│   │       └── versions/
│   │
│   ├── services/                # Business logic
│   │   ├── auth_service.py      # JWT, OAuth, token refresh
│   │   ├── trip_service.py      # Trip lifecycle
│   │   ├── user_service.py      # Profile, preferences, stats
│   │   ├── rag_service.py       # Embedding + retrieval
│   │   └── recommendation_service.py
│   │
│   ├── api/                     # Route handlers
│   │   ├── routes.py            # Planning routes (enhanced from v1)
│   │   ├── auth_routes.py       # Login, signup, OAuth, refresh
│   │   ├── trip_routes.py       # Trip CRUD, share, regenerate
│   │   ├── user_routes.py       # Profile, preferences
│   │   └── explore_routes.py    # Public trips, trending
│   │
│   ├── agents/                  # LangGraph (enhanced)
│   │   ├── travel_agent.py      # Graph definition (now 4 nodes)
│   │   ├── nodes.py             # Node functions (separated from graph)
│   │   └── prompts.py           # Extracted prompt templates
│   │
│   ├── tools/                   # External API wrappers
│   │   ├── places.py            # Google Places (from v1)
│   │   ├── weather.py           # OpenWeather (from v1)
│   │   └── embeddings.py        # Embedding generation
│   │
│   ├── jobs/                    # Background tasks
│   │   ├── scheduler.py         # APScheduler config
│   │   ├── reminder_job.py      # Trip reminder push notifications
│   │   └── recommendation_job.py # Weekly recommendation refresh
│   │
│   └── middleware/
│       ├── rate_limit.py        # Request rate limiting
│       └── logging.py           # Structured request logging
│
├── tests/
│   ├── conftest.py              # Fixtures: test DB, client, auth
│   ├── unit/
│   │   ├── test_auth_service.py
│   │   ├── test_trip_service.py
│   │   ├── test_rag_service.py
│   │   └── test_nodes.py
│   └── integration/
│       ├── test_auth_routes.py
│       ├── test_trip_routes.py
│       └── test_plan_routes.py
│
├── alembic.ini
├── requirements.txt
├── Dockerfile
└── .env.example
```

---

## 4. Configuration & Environment

### Expanded Settings

```python
# app/config.py
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    # === Existing (from v1) ===
    anthropic_api_key: str = ""
    google_places_api_key: str = ""
    openweather_api_key: str = ""
    cors_origins: str = "http://localhost:3000,http://localhost:5173"

    # === Database ===
    database_url: str = "postgresql+asyncpg://tripcraft:tripcraft@localhost:5432/tripcraft"

    # === Auth ===
    jwt_secret_key: str = ""            # MUST set in production
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 30

    # === OAuth ===
    google_client_id: str = ""
    google_client_secret: str = ""
    apple_client_id: str = ""
    apple_team_id: str = ""
    apple_key_id: str = ""
    apple_private_key_path: str = ""

    # === Embeddings ===
    embedding_model: str = "voyage-3"
    embedding_dimensions: int = 1024

    # === Push Notifications ===
    expo_push_url: str = "https://exp.host/--/api/v2/push/send"

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",")]

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
```

### `.env.example`

```bash
# Required
ANTHROPIC_API_KEY=
JWT_SECRET_KEY=                    # openssl rand -hex 32
DATABASE_URL=postgresql+asyncpg://tripcraft:tripcraft@localhost:5432/tripcraft

# OAuth (required for social login)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
APPLE_CLIENT_ID=
APPLE_TEAM_ID=
APPLE_KEY_ID=
APPLE_PRIVATE_KEY_PATH=

# Optional (have mock fallbacks)
GOOGLE_PLACES_API_KEY=
OPENWEATHER_API_KEY=

# Optional
CORS_ORIGINS=http://localhost:3000,http://localhost:5173
EMBEDDING_MODEL=voyage-3
```

---

## 5. Authentication System

### JWT Token Pair Strategy

```
                         Web (Browser)                Mobile (App)
Access Token  │  In-memory (Zustand)           expo-secure-store
              │  15-minute TTL                 15-minute TTL
              │  Sent as Authorization header  Sent as Authorization header
              │
Refresh Token │  httpOnly cookie               expo-secure-store
              │  30-day TTL                    30-day TTL
              │  Auto-sent with requests       Sent in POST /auth/refresh body
```

### Auth Service

```python
# app/services/auth_service.py
import jwt
from datetime import datetime, timedelta
from passlib.context import CryptContext

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

class AuthService:
    def __init__(self, user_repo: UserRepository):
        self.user_repo = user_repo

    async def signup(self, email: str, password: str, name: str) -> TokenPair:
        existing = await self.user_repo.get_by_email(email)
        if existing:
            raise ConflictError("Email already registered")

        user = await self.user_repo.create(
            email=email,
            password_hash=pwd_context.hash(password),
            name=name,
        )
        return self._create_token_pair(user)

    async def login(self, email: str, password: str) -> TokenPair:
        user = await self.user_repo.get_by_email(email)
        if not user or not pwd_context.verify(password, user.password_hash):
            raise AuthenticationError("Invalid email or password")
        return self._create_token_pair(user)

    async def oauth_google(self, code: str) -> TokenPair:
        google_user = await self._exchange_google_code(code)
        user = await self.user_repo.get_or_create_oauth(
            provider="google",
            provider_id=google_user["sub"],
            email=google_user["email"],
            name=google_user["name"],
            avatar_url=google_user.get("picture"),
        )
        return self._create_token_pair(user)

    async def refresh(self, refresh_token: str) -> TokenPair:
        payload = self._decode_token(refresh_token, expected_type="refresh")
        user = await self.user_repo.get_by_id(payload["sub"])
        if not user:
            raise AuthenticationError("User not found")
        return self._create_token_pair(user)

    def _create_token_pair(self, user) -> TokenPair:
        now = datetime.utcnow()
        access = jwt.encode(
            {"sub": str(user.id), "type": "access",
             "exp": now + timedelta(minutes=settings.access_token_expire_minutes)},
            settings.jwt_secret_key, algorithm=settings.jwt_algorithm,
        )
        refresh = jwt.encode(
            {"sub": str(user.id), "type": "refresh",
             "exp": now + timedelta(days=settings.refresh_token_expire_days)},
            settings.jwt_secret_key, algorithm=settings.jwt_algorithm,
        )
        return TokenPair(access_token=access, refresh_token=refresh, user=user.to_response())

    def _decode_token(self, token: str, expected_type: str) -> dict:
        try:
            payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
        except jwt.ExpiredSignatureError:
            raise AuthenticationError("Token expired")
        except jwt.InvalidTokenError:
            raise AuthenticationError("Invalid token")
        if payload.get("type") != expected_type:
            raise AuthenticationError("Invalid token type")
        return payload
```

### FastAPI Dependencies

```python
# app/dependencies.py
from sqlalchemy.ext.asyncio import AsyncSession

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise

async def get_current_user(
    authorization: str = Header(None),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Require authentication. Returns the authenticated User ORM object."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing authorization header")
    token = authorization.removeprefix("Bearer ")
    auth_service = AuthService(UserRepository(db))
    payload = auth_service._decode_token(token, expected_type="access")
    user = await UserRepository(db).get_by_id(payload["sub"])
    if not user:
        raise HTTPException(401, "User not found")
    return user

async def get_optional_user(
    authorization: str = Header(None),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Optional authentication. Returns User if authenticated, None otherwise."""
    if not authorization:
        return None
    try:
        return await get_current_user(authorization, db)
    except HTTPException:
        return None
```

Usage:

```python
@router.get("/trips")
async def list_trips(user: User = Depends(get_current_user)):
    ...  # user guaranteed to be authenticated

@router.get("/trips/public")
async def list_public_trips(user: User | None = Depends(get_optional_user)):
    ...  # user may or may not be authenticated
```

---

## 6. API Endpoints

### Auth Routes (`/api/auth/`)

| Method | Path | Auth | Body / Params | Response |
|--------|------|------|--------------|----------|
| POST | `/auth/signup` | No | `{email, password, name}` | `{access_token, user}` + refresh cookie |
| POST | `/auth/login` | No | `{email, password}` | `{access_token, user}` + refresh cookie |
| POST | `/auth/refresh` | Cookie | (none, cookie auto-sent) | `{access_token}` + new refresh cookie |
| POST | `/auth/logout` | Yes | (none) | Clears refresh cookie |
| GET | `/auth/google` | No | (none) | Redirect to Google consent |
| GET | `/auth/google/callback` | No | `?code=...` | `{access_token, user}` + refresh cookie |
| GET | `/auth/apple` | No | (none) | Redirect to Apple consent |
| POST | `/auth/apple/callback` | No | `{code, id_token}` | `{access_token, user}` + refresh cookie |

### Trip Routes (`/api/trips/`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/trips` | Yes | List user's trips (paginated: `?offset=0&limit=20`) |
| POST | `/trips` | Yes | Save a generated trip |
| GET | `/trips/:id` | Yes | Get trip detail (owner only) |
| PUT | `/trips/:id` | Yes | Update trip (notes, reorder places) |
| DELETE | `/trips/:id` | Yes | Delete trip |
| POST | `/trips/:id/share` | Yes | Generate share link, returns `{share_id, url}` |
| DELETE | `/trips/:id/share` | Yes | Revoke share link |
| POST | `/trips/:id/regenerate-day` | Yes | Body: `{day: 2}`, regenerate one day |
| GET | `/trips/:id/directions` | Yes | `?day=1`, returns polyline for day's route |
| GET | `/trips/public` | Optional | `?sort=views|rating|recent&offset=0&limit=20` |
| GET | `/trips/featured` | No | Top 6 for landing page |

### User Routes (`/api/users/`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/users/me` | Yes | Profile + computed stats |
| PUT | `/users/me` | Yes | Update name, email |
| PUT | `/users/me/preferences` | Yes | Update default trip preferences |
| PUT | `/users/me/password` | Yes | Change password (requires current) |
| POST | `/users/me/push-token` | Yes | Register device push token |
| DELETE | `/users/me/push-token` | Yes | Unregister push token |
| GET | `/users/me/export` | Yes | Export all trips as JSON |
| DELETE | `/users/me` | Yes | Delete account + all data (GDPR) |

### Planning Routes (`/api/plan/` — enhanced from v1)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/plan` | Yes | Generate plan (blocking) |
| POST | `/plan/stream` | Yes | Generate plan (SSE streaming) |
| GET | `/search/places` | Optional | Place autocomplete/search |
| GET | `/health` | No | Health check (includes DB status) |

### Recommendation Routes (`/api/recommendations/`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/recommendations` | Yes | Personalized destination suggestions (top 6) |
| GET | `/recommendations/insight` | Yes | `?city=Tokyo`, one-sentence personalization |
| GET | `/destinations/trending` | No | Trending destinations from recent activity |

---

## 7. LangGraph Agent Pipeline (Enhanced)

### Updated Graph Topology

```
                    ┌──────────────────┐
                    │   personalize    │ ← NEW: RAG context injection
                    └────────┬─────────┘
                             │
              ┌──────────────┴──────────────┐
              │                             │
     ┌────────▼────────┐          ┌─────────▼────────┐
     │  fetch_weather   │          │  fetch_places    │  ← NOW PARALLEL
     └────────┬────────┘          └─────────┬────────┘
              │                             │
              └──────────────┬──────────────┘
                             │
                    ┌────────▼─────────┐
                    │  plan_itinerary  │
                    └────────┬─────────┘
                             │
                           END
```

### Changes from v1

1. **New `personalize` node** — runs first when user is authenticated; retrieves RAG context from past trips.
2. **Parallel execution** — `fetch_weather` and `fetch_places` now run concurrently.
3. **Enhanced prompt** — includes personalization context from RAG.

### Graph Definition

```python
# app/agents/travel_agent.py
from langgraph.graph import StateGraph, END

def build_graph():
    graph = StateGraph(dict)

    graph.add_node("personalize", node_personalize)
    graph.add_node("fetch_weather", node_fetch_weather)
    graph.add_node("fetch_places", node_fetch_places)
    graph.add_node("plan_itinerary", node_plan_itinerary)

    graph.set_entry_point("personalize")

    # After personalization, weather and places run in parallel
    graph.add_edge("personalize", "fetch_weather")
    graph.add_edge("personalize", "fetch_places")

    # Both must complete before planning
    graph.add_edge("fetch_weather", "plan_itinerary")
    graph.add_edge("fetch_places", "plan_itinerary")

    graph.add_edge("plan_itinerary", END)

    return graph.compile()

travel_graph = build_graph()  # Compiled once at module load
```

### Node Functions

```python
# app/agents/nodes.py

async def node_personalize(state: dict) -> dict:
    """Retrieve RAG context for authenticated users."""
    user_id = state.get("user_id")
    if not user_id:
        return {"personalization_context": "", "step": "personalize_done"}

    rag_service = get_rag_service()
    query = f"Trip to {state['city']}, {state['country']}, {state['days']} days"
    if prefs := state.get("preferences"):
        query += f", food: {prefs.get('food_style', '')}, style: {prefs.get('attraction_style', '')}"

    context = await rag_service.retrieve_user_context(user_id, query, top_k=3)
    return {"personalization_context": context, "step": "personalize_done"}


async def node_fetch_weather(state: dict) -> dict:
    """Fetch weather — unchanged from v1 except supports travel_dates."""
    if dates := state.get("travel_dates"):
        weather = await get_weather_forecast(state["city"], state["country"], dates["start"])
    else:
        weather = await get_weather(state["city"], state["country"])
    return {"weather_info": weather, "step": "weather_done"}


async def node_fetch_places(state: dict) -> dict:
    """Fetch places — now runs restaurants + attractions in parallel."""
    import asyncio
    prefs = state.get("preferences", {})
    city_full = f"{state['city']}, {state['country']}"
    food_q = prefs.get("food_style", "popular local food")
    attr_q = prefs.get("attraction_style", "popular attractions")

    restaurants, attractions = await asyncio.gather(
        search_places(food_q, city_full, "restaurant", 12),
        search_places(attr_q, city_full, "tourist_attraction", 12),
    )
    return {
        "raw_restaurants": restaurants,
        "raw_attractions": attractions,
        "step": "places_done",
    }


async def node_plan_itinerary(state: dict) -> dict:
    """Plan itinerary — enhanced with personalization context."""
    # ... same as v1 but with personalization_context injected into prompt
    system_prompt = build_planning_prompt(
        state.get("personalization_context", ""),
        state["weather_info"],
    )
    # ... rest of v1 logic (format places, call Claude, parse JSON, merge metadata)
```

### Prompt Templates

```python
# app/agents/prompts.py

PLANNING_SYSTEM_PROMPT = """You are an expert travel planner.
Respond ONLY with valid JSON matching this schema exactly:
{schema}

Rules:
- Select the BEST places from the provided lists
- Use exact names, addresses, and coordinates from the provided data
- Balance walking distances per day (group nearby places)
- Each day: 2–3 morning/afternoon attractions + lunch + dinner
- Tips should be practical (transport, etiquette, money, safety)
{personalization_section}"""

PERSONALIZATION_SECTION = """
The traveler has shared this context from their past trips:
{context}

Use this to tailor recommendations:
- Prioritize similar cuisines and experiences they've enjoyed
- Avoid categories they haven't shown interest in
- Reference their past experiences naturally in descriptions"""

def build_planning_prompt(personalization_context: str, weather_info: str) -> str:
    personalization = ""
    if personalization_context:
        personalization = PERSONALIZATION_SECTION.format(context=personalization_context)
    return PLANNING_SYSTEM_PROMPT.format(
        schema=PLAN_JSON_SCHEMA,
        personalization_section=personalization,
    )
```

### Updated TravelState

```python
# app/models/travel.py — additions to TravelState
class TravelState(BaseModel):
    # v1 fields
    city: str = ""
    country: str = ""
    days: int = 3
    preferences: dict = {}
    weather_info: str = ""
    raw_restaurants: list[Any] = []
    raw_attractions: list[Any] = []
    final_plan: Optional[TravelPlan] = None
    step: str = "init"

    # v2 additions
    user_id: Optional[str] = None
    personalization_context: str = ""
    travel_dates: Optional[dict] = None       # {start: "2026-03-15", end: "2026-03-17"}
```

---

## 8. RAG Engine

### Architecture

```
┌─────────────────────────────────────────────────────┐
│  RAG Engine                                         │
│                                                     │
│  Indexing (write path):                             │
│  Trip saved → extract text → embed → store in PG    │
│                                                     │
│  Retrieval (read path):                             │
│  Query → embed → pgvector cosine similarity search  │
│  → rank → format context string → inject into prompt│
│                                                     │
│  Two vector collections:                            │
│  1. user_trips — per-user, private trip embeddings  │
│  2. place_knowledge — global destination knowledge  │
└─────────────────────────────────────────────────────┘
```

### Embedding Generation

```python
# app/tools/embeddings.py
import httpx

async def generate_embedding(text: str) -> list[float]:
    """Generate embedding via Voyage API (through Anthropic)."""
    async with httpx.AsyncClient() as client:
        response = await client.post(
            "https://api.voyageai.com/v1/embeddings",
            headers={"Authorization": f"Bearer {settings.voyage_api_key}"},
            json={"model": settings.embedding_model, "input": text},
        )
        response.raise_for_status()
        return response.json()["data"][0]["embedding"]
```

### What Gets Embedded

**Trip embeddings** (on save):

```python
def trip_to_text(trip: TravelPlan, preferences: dict) -> str:
    places = []
    for day in trip.itinerary:
        for p in day.morning + day.afternoon:
            places.append(f"{p.name} ({', '.join(p.types or [])})")
        if day.lunch: places.append(f"{day.lunch.name} (restaurant)")
        if day.dinner: places.append(f"{day.dinner.name} (restaurant)")

    return (
        f"Trip to {trip.city}, {trip.country}, {trip.days} days. "
        f"Food: {preferences.get('food_style', 'any')}. "
        f"Style: {preferences.get('attraction_style', 'any')}. "
        f"Budget: {preferences.get('budget', 'moderate')}. "
        f"Places: {', '.join(places)}. "
        f"Summary: {trip.summary}"
    )
```

**Place knowledge embeddings** (populated via admin script or background job):

```python
def destination_to_text(dest: dict) -> str:
    return (
        f"{dest['city']}, {dest['country']}. "
        f"Known for: {dest['known_for']}. "
        f"Best season: {dest['best_season']}. "
        f"Categories: {', '.join(dest['categories'])}."
    )
```

### RAG Service

```python
# app/services/rag_service.py
class RAGService:
    def __init__(self, embedding_repo: EmbeddingRepository):
        self.embedding_repo = embedding_repo

    async def index_trip(self, user_id: str, trip: TravelPlan, preferences: dict):
        """Generate and store embedding when a trip is saved."""
        text = trip_to_text(trip, preferences)
        vector = await generate_embedding(text)
        await self.embedding_repo.upsert(
            source_type="user_trip",
            source_id=str(trip.id),
            user_id=user_id,
            text=text,
            vector=vector,
        )

    async def retrieve_user_context(self, user_id: str, query: str, top_k: int = 3) -> str:
        """Retrieve relevant context for personalized planning."""
        query_vector = await generate_embedding(query)

        # 1. Search user's past trips
        trip_results = await self.embedding_repo.similarity_search(
            vector=query_vector,
            filters={"user_id": user_id, "source_type": "user_trip"},
            top_k=top_k,
        )

        # 2. Search global place knowledge
        knowledge_results = await self.embedding_repo.similarity_search(
            vector=query_vector,
            filters={"source_type": "place_knowledge"},
            top_k=top_k,
        )

        parts = []
        if trip_results:
            parts.append("From your past trips:\n" +
                "\n".join(f"- {r.text}" for r in trip_results))
        if knowledge_results:
            parts.append("Local knowledge:\n" +
                "\n".join(f"- {r.text}" for r in knowledge_results))

        return "\n\n".join(parts)

    async def get_insight(self, user_id: str, city: str) -> str:
        """One-sentence personalization insight for a destination."""
        query_vector = await generate_embedding(f"Traveling to {city}")
        results = await self.embedding_repo.similarity_search(
            vector=query_vector,
            filters={"user_id": user_id, "source_type": "user_trip"},
            top_k=2,
        )
        if not results:
            return ""

        # Ask Claude for a brief insight
        from anthropic import AsyncAnthropic
        client = AsyncAnthropic()
        response = await client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=100,
            messages=[{"role": "user", "content":
                f"Past trips:\n{chr(10).join(r.text for r in results)}\n\n"
                f"Write ONE sentence about what this traveler would enjoy in {city}."}],
        )
        return response.content[0].text
```

---

## 9. Recommendation System

### Algorithm

```
1. Fetch all user trip embeddings
2. Compute centroid vector (mean of all trip vectors)
3. Similarity search centroid against destination knowledge base
4. Filter out already-visited cities
5. Return top N with match reason
```

### Implementation

```python
# app/services/recommendation_service.py
import numpy as np

class RecommendationService:
    def __init__(self, embedding_repo: EmbeddingRepository, trip_repo: TripRepository):
        self.embedding_repo = embedding_repo
        self.trip_repo = trip_repo

    async def get_recommendations(self, user_id: str, limit: int = 6) -> list[dict]:
        trips = await self.trip_repo.list_by_user(user_id)
        if not trips:
            return await self._popular_destinations(limit)

        user_embeddings = await self.embedding_repo.get_by_user(user_id, "user_trip")
        if not user_embeddings:
            return await self._popular_destinations(limit)

        # Centroid = average preference vector
        centroid = np.mean([e.vector for e in user_embeddings], axis=0).tolist()
        visited = {t.city.lower() for t in trips}

        candidates = await self.embedding_repo.similarity_search(
            vector=centroid,
            filters={"source_type": "destination"},
            top_k=limit * 3,
        )

        results = []
        for c in candidates:
            city = c.metadata.get("city", "").lower()
            if city not in visited:
                results.append({
                    "city": c.metadata["city"],
                    "country": c.metadata["country"],
                    "reason": c.metadata.get("reason", ""),
                    "score": c.score,
                    "image_url": c.metadata.get("image_url"),
                })
            if len(results) >= limit:
                break

        return results

    async def _popular_destinations(self, limit: int) -> list[dict]:
        """Fallback: return most-planned destinations."""
        return await self.trip_repo.get_trending_destinations(limit)
```

---

## 10. Database Access Layer

### Async Engine

```python
# app/db/engine.py
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker

engine = create_async_engine(
    settings.database_url,
    pool_size=20,
    max_overflow=10,
    pool_pre_ping=True,
)

async_session_factory = async_sessionmaker(engine, expire_on_commit=False)
```

### Repository Pattern

```python
# app/db/repositories/trip_repo.py
class TripRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(self, user_id: str, plan: TravelPlan, preferences: dict) -> Trip:
        trip = Trip(
            user_id=user_id,
            city=plan.city,
            country=plan.country,
            days=plan.days,
            plan_data=plan.model_dump(),
            preferences=preferences,
        )
        self.session.add(trip)
        await self.session.flush()
        return trip

    async def list_by_user(self, user_id: str, offset: int = 0, limit: int = 20) -> list[Trip]:
        result = await self.session.execute(
            select(Trip).where(Trip.user_id == user_id)
            .order_by(Trip.created_at.desc())
            .offset(offset).limit(limit)
        )
        return list(result.scalars().all())

    async def get_by_id(self, trip_id: str, user_id: str) -> Trip | None:
        result = await self.session.execute(
            select(Trip).where(Trip.id == trip_id, Trip.user_id == user_id)
        )
        return result.scalar_one_or_none()

    async def get_by_share_id(self, share_id: str) -> Trip | None:
        result = await self.session.execute(
            select(Trip).where(Trip.share_id == share_id)
        )
        trip = result.scalar_one_or_none()
        if trip:
            trip.view_count += 1
        return trip

    async def generate_share_id(self, trip_id: str, user_id: str) -> str:
        trip = await self.get_by_id(trip_id, user_id)
        if not trip:
            raise NotFoundError("Trip not found")
        if not trip.share_id:
            trip.share_id = generate_short_id()  # 8-char base62
        return trip.share_id
```

### Embedding Repository

```python
# app/db/repositories/embedding_repo.py
class EmbeddingRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def upsert(self, source_type: str, source_id: str, user_id: str | None,
                     text: str, vector: list[float]):
        existing = await self.session.execute(
            select(Embedding).where(
                Embedding.source_type == source_type,
                Embedding.source_id == source_id,
            )
        )
        emb = existing.scalar_one_or_none()
        if emb:
            emb.text = text
            emb.vector = vector
        else:
            emb = Embedding(
                source_type=source_type, source_id=source_id,
                user_id=user_id, text=text, vector=vector,
            )
            self.session.add(emb)
        await self.session.flush()

    async def similarity_search(
        self, vector: list[float], filters: dict, top_k: int = 5
    ) -> list[EmbeddingResult]:
        query = (
            select(Embedding, Embedding.vector.cosine_distance(vector).label("distance"))
            .order_by("distance")
            .limit(top_k)
        )
        for key, value in filters.items():
            query = query.where(getattr(Embedding, key) == value)

        result = await self.session.execute(query)
        return [
            EmbeddingResult(text=row.Embedding.text, score=1 - row.distance,
                           metadata=row.Embedding.metadata)
            for row in result
        ]
```

### Alembic Migrations

```bash
# One-time setup
cd backend && alembic init app/db/migrations

# Generate migration after ORM changes
alembic revision --autogenerate -m "add trips table"

# Apply
alembic upgrade head

# Rollback
alembic downgrade -1
```

---

## 11. Background Jobs

### APScheduler Setup

```python
# app/jobs/scheduler.py
from apscheduler.schedulers.asyncio import AsyncIOScheduler

scheduler = AsyncIOScheduler()

def setup_jobs():
    scheduler.add_job(send_trip_reminders, trigger="interval", hours=1, id="reminders")
    scheduler.add_job(refresh_recommendations, trigger="cron", day_of_week="mon", hour=9, id="recs")
    scheduler.start()
```

### Trip Reminder Job

```python
# app/jobs/reminder_job.py
async def send_trip_reminders():
    """Push notification 1 day before trip start date."""
    async with async_session_factory() as session:
        trip_repo = TripRepository(session)
        tomorrow = date.today() + timedelta(days=1)
        trips = await trip_repo.get_trips_starting_on(tomorrow)

        for trip in trips:
            push_repo = PushTokenRepository(session)
            tokens = await push_repo.get_by_user(trip.user_id)
            for token in tokens:
                await send_expo_push(
                    token=token.token,
                    title=f"Your {trip.city} trip starts tomorrow!",
                    body="Check your Day 1 itinerary.",
                    data={"trip_id": str(trip.id)},
                )
        await session.commit()
```

### App Lifespan

```python
# app/main.py
from contextlib import asynccontextmanager

@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_jobs()
    yield
    scheduler.shutdown()

app = FastAPI(title="TripCraft API", version="2.0.0", lifespan=lifespan)
```

---

## 12. Push Notifications

### Expo Push API

```python
# app/tools/push.py
import httpx

async def send_expo_push(token: str, title: str, body: str, data: dict | None = None):
    async with httpx.AsyncClient() as client:
        await client.post(
            settings.expo_push_url,
            json={"to": token, "title": title, "body": body,
                  "data": data or {}, "sound": "default"},
        )
```

### Push Token Registration

```python
@router.post("/users/me/push-token")
async def register_push_token(
    body: PushTokenRequest,  # {token: str, platform: "ios" | "android"}
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = PushTokenRepository(db)
    await repo.upsert(user_id=user.id, token=body.token, platform=body.platform)
    return {"status": "ok"}
```

---

## 13. Error Handling

### Structured Error Response

```json
{
  "error": {
    "code": "TRIP_NOT_FOUND",
    "message": "Trip with id abc123 not found"
  }
}
```

### Application Exceptions

```python
# app/exceptions.py
class AppError(Exception):
    def __init__(self, code: str, message: str, status: int = 400):
        self.code = code
        self.message = message
        self.status = status

class AuthenticationError(AppError):
    def __init__(self, message: str = "Authentication failed"):
        super().__init__("UNAUTHORIZED", message, 401)

class NotFoundError(AppError):
    def __init__(self, message: str = "Resource not found"):
        super().__init__("NOT_FOUND", message, 404)

class ConflictError(AppError):
    def __init__(self, message: str = "Conflict"):
        super().__init__("CONFLICT", message, 409)
```

### Global Exception Handlers

```python
# app/main.py
@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError):
    return JSONResponse(
        status_code=exc.status,
        content={"error": {"code": exc.code, "message": exc.message}},
    )

@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred"}},
    )
```

---

## 14. Rate Limiting & Security

### Rate Limits

```python
# app/middleware/rate_limit.py
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
```

| Endpoint | Limit | Reason |
|----------|-------|--------|
| `POST /auth/login` | 10/min | Prevent brute force |
| `POST /auth/signup` | 5/min | Prevent spam registration |
| `POST /plan/stream` | 5/min | Claude API cost control |
| `GET /recommendations` | 20/min | Embedding API cost |
| All other authenticated | 60/min | General protection |

### Security Measures

| Threat | Mitigation |
|--------|-----------|
| XSS | httpOnly refresh cookies (web), no token in localStorage |
| CSRF | SameSite=Lax cookie, Origin header check |
| SQL injection | SQLAlchemy parameterized queries |
| Brute force | Rate limiting + account lockout after 5 failures |
| Password storage | bcrypt with automatic salting |
| Token theft | Short access TTL (15 min), refresh rotation |
| CORS | Explicit origin allowlist |
| Input validation | Pydantic on all request bodies |
| Data leakage | Separate response models (never expose password_hash) |

---

## 15. Testing Strategy

### Structure

```
tests/
├── conftest.py              # Test DB, client, fixtures
├── unit/
│   ├── test_auth_service.py
│   ├── test_trip_service.py
│   ├── test_rag_service.py
│   └── test_nodes.py       # LangGraph node functions
└── integration/
    ├── test_auth_routes.py
    ├── test_trip_routes.py
    └── test_plan_routes.py
```

### Test Database Fixture

```python
# tests/conftest.py
@pytest.fixture
async def db():
    test_engine = create_async_engine("postgresql+asyncpg://localhost/tripcraft_test")
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with async_sessionmaker(test_engine)() as session:
        yield session
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)

@pytest.fixture
async def client(db):
    app.dependency_overrides[get_db] = lambda: db
    async with AsyncClient(app=app, base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()

@pytest.fixture
async def auth_headers(client):
    await client.post("/api/auth/signup", json={"email": "t@t.com", "password": "test1234", "name": "T"})
    r = await client.post("/api/auth/login", json={"email": "t@t.com", "password": "test1234"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
```

### Running Tests

```bash
cd backend
pytest                                    # all tests
pytest tests/unit/test_auth_service.py    # single file
pytest -k "test_login"                    # by name pattern
pytest --cov=app --cov-report=html        # with coverage
```

---

## 16. Deployment

### Dockerfile

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### Docker Compose

```yaml
services:
  db:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_DB: tripcraft
      POSTGRES_USER: tripcraft
      POSTGRES_PASSWORD: tripcraft
    ports: ["5432:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]

  backend:
    build: ./backend
    environment:
      DATABASE_URL: postgresql+asyncpg://tripcraft:tripcraft@db:5432/tripcraft
      ANTHROPIC_API_KEY: ${ANTHROPIC_API_KEY}
      JWT_SECRET_KEY: ${JWT_SECRET_KEY}
    ports: ["8000:8000"]
    depends_on: [db]

volumes:
  pgdata:
```

### Production Checklist

| Item | How |
|------|-----|
| Process manager | `gunicorn -k uvicorn.workers.UvicornWorker -w 4` |
| HTTPS | TLS termination at load balancer |
| Migrations | Run `alembic upgrade head` before app start in deploy pipeline |
| Secrets | Cloud secret manager (not .env files) |
| Monitoring | Structured JSON logs + Sentry |
| Health check | `GET /api/health` verifies DB connection |
| Backups | Automated PostgreSQL backups (daily) |
