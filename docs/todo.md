# TripCraft v2 — Backend TODO

> Tracks all unimplemented features from the v2 backend design doc (`docs/backend_design.md`).

---

## High Priority

### Database (PostgreSQL + pgvector)
- [ ] `db/engine.py` — async SQLAlchemy engine + session factory
- [ ] `db/base.py` — declarative base
- [ ] `db/orm/user.py` — User table
- [ ] `db/orm/trip.py` — Trip table
- [ ] `db/orm/push_token.py` — PushToken table
- [ ] `db/orm/embedding.py` — Embedding table (pgvector)
- [ ] Alembic setup (`alembic.ini`, `db/migrations/env.py`)
- [ ] Initial migration (all tables)
- [ ] Add `database_url` to `config.py` Settings

### Authentication (JWT + OAuth)
- [ ] `services/auth_service.py` — JWT creation, validation, password hashing (bcrypt)
- [ ] `dependencies.py` — `get_db`, `get_current_user`, `get_optional_user`
- [ ] `models/auth.py` — `TokenResponse`, `LoginRequest`, `OAuthCallback` schemas
- [ ] `api/auth_routes.py`:
  - [ ] `POST /auth/signup`
  - [ ] `POST /auth/login`
  - [ ] `POST /auth/refresh` (httpOnly cookie)
  - [ ] `POST /auth/logout`
  - [ ] `GET /auth/google` + `GET /auth/google/callback`
  - [ ] `GET /auth/apple` + `POST /auth/apple/callback`
- [ ] Add JWT/OAuth settings to `config.py` (`jwt_secret_key`, `google_client_id`, etc.)

### User System
- [ ] `models/user.py` — `UserCreate`, `UserResponse`, `UserUpdate` schemas
- [ ] `db/repositories/user_repo.py` — User CRUD, `get_by_email`, `get_or_create_oauth`

### Trip CRUD
- [ ] `models/trip.py` — `TripCreate`, `TripResponse`, `TripListResponse` schemas
- [ ] `db/repositories/trip_repo.py` — CRUD, sharing, pagination, trending
- [ ] `services/trip_service.py` — trip lifecycle, authorization checks
- [ ] `api/trip_routes.py`:
  - [ ] `GET /trips` — list user's trips (paginated)
  - [ ] `POST /trips` — save a generated trip
  - [ ] `GET /trips/:id` — get trip detail (owner only)
  - [ ] `PUT /trips/:id` — update trip (notes, reorder)
  - [ ] `DELETE /trips/:id` — delete trip
  - [ ] `POST /trips/:id/share` — generate share link
  - [ ] `DELETE /trips/:id/share` — revoke share link
  - [ ] `POST /trips/:id/regenerate-day` — regenerate one day
  - [ ] `GET /trips/:id/directions` — polyline for day's route

---

## Medium Priority

### RAG Engine
- [ ] `tools/embeddings.py` — Voyage API embedding generation
- [ ] `db/repositories/embedding_repo.py` — upsert, pgvector cosine similarity search
- [ ] `services/rag_service.py` — `index_trip`, `retrieve_user_context`, `get_insight`
- [ ] Trip-to-text conversion for embedding generation

### LangGraph Pipeline Enhancements
- [ ] New `personalize` node — RAG context injection for authenticated users
- [ ] Update graph: `personalize` → parallel `fetch_weather` + `fetch_places` → `plan_itinerary`
- [ ] Add `user_id`, `personalization_context`, `travel_dates` to `TravelState`
- [ ] Inject personalization context into planning prompt

### Recommendation System
- [ ] `services/recommendation_service.py` — centroid-based vector matching
- [ ] `api/explore_routes.py`:
  - [ ] `GET /recommendations` — personalized destination suggestions
  - [ ] `GET /recommendations/insight` — one-sentence personalization
  - [ ] `GET /destinations/trending` — trending from recent activity

### User Routes
- [ ] `api/user_routes.py`:
  - [ ] `GET /users/me` — profile + computed stats
  - [ ] `PUT /users/me` — update name, email
  - [ ] `PUT /users/me/preferences` — update default trip preferences
  - [ ] `PUT /users/me/password` — change password
  - [ ] `POST /users/me/push-token` — register device push token
  - [ ] `DELETE /users/me/push-token` — unregister push token
  - [ ] `GET /users/me/export` — export all trips as JSON
  - [ ] `DELETE /users/me` — delete account + all data (GDPR)

### Rate Limiting & Security
- [ ] `middleware/rate_limit.py` — slowapi setup
- [ ] Per-endpoint limits: login 10/min, signup 5/min, plan/stream 5/min, recommendations 20/min
- [ ] Account lockout after 5 failed login attempts

### Structured Error Handling
- [ ] `exceptions.py` — `AppError`, `AuthenticationError`, `NotFoundError`, `ConflictError`
- [ ] Global exception handlers in `main.py` (`app_error_handler`, `unhandled_error_handler`)
- [ ] Structured JSON error response format: `{"error": {"code": "...", "message": "..."}}`

### Testing
- [ ] `tests/conftest.py` — test DB fixture, async client, auth helpers
- [ ] `tests/unit/test_auth_service.py`
- [ ] `tests/unit/test_trip_service.py`
- [ ] `tests/unit/test_rag_service.py`
- [ ] `tests/unit/test_nodes.py`
- [ ] `tests/integration/test_auth_routes.py`
- [ ] `tests/integration/test_trip_routes.py`
- [ ] `tests/integration/test_plan_routes.py`

---

## Low Priority

### Quick Wins
- [ ] Parallel place fetching — wrap `search_places` calls in `asyncio.gather()` in `travel_agent.py`
- [ ] Extract prompts to `agents/prompts.py`
- [ ] Extract node functions to `agents/nodes.py`

### Background Jobs
- [ ] `jobs/scheduler.py` — APScheduler async setup
- [ ] `jobs/reminder_job.py` — push notification 1 day before trip
- [ ] `jobs/recommendation_job.py` — weekly recommendation refresh
- [ ] Embedding generation job for saved trips
- [ ] App lifespan integration (`setup_jobs` / `scheduler.shutdown`)

### Push Notifications
- [ ] `tools/push.py` — Expo Push API wrapper
- [ ] Push token registration/unregistration endpoints (under user routes)

### Explore Routes
- [ ] `GET /trips/public` — public trips with sort (views/rating/recent)
- [ ] `GET /trips/featured` — top 6 for landing page

### Logging
- [ ] `middleware/logging.py` — structured request logging

### Deployment
- [ ] `Dockerfile`
- [ ] `docker-compose.yml` (backend + pgvector DB)
- [ ] `.env.example` (expanded with all v2 vars)
- [ ] Production checklist (gunicorn, TLS, migrations, secrets, monitoring)

---

## Suggested Implementation Order

1. **Database + Config** — foundation for everything else
2. **Auth (JWT)** — signup, login, refresh, dependencies
3. **Trip CRUD** — save/list/get/update/delete
4. **Structured errors** — consistent API responses
5. **Quick wins** — parallel fetching, prompt extraction
6. **User routes** — profile, preferences
7. **Trip sharing** — share links, public trips
8. **RAG engine** — embeddings, retrieval
9. **Personalize node** — LangGraph enhancement
10. **Recommendations** — destination suggestions
11. **Rate limiting** — protect endpoints
12. **Testing** — unit + integration
13. **Background jobs + push** — reminders, notifications
14. **Deployment** — Docker, production config
