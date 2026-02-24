# TripCraft v2 — Database Design

> PostgreSQL 16 + pgvector + SQLAlchemy (async) + Alembic

---

## Table of Contents

1. [Overview](#1-overview)
2. [Technology Choices](#2-technology-choices)
3. [Schema Diagram](#3-schema-diagram)
4. [Table Definitions](#4-table-definitions)
5. [ORM Models](#5-orm-models)
6. [Indexes & Performance](#6-indexes--performance)
7. [Vector Storage (pgvector)](#7-vector-storage-pgvector)
8. [Migration Strategy](#8-migration-strategy)
9. [Query Patterns](#9-query-patterns)
10. [Data Lifecycle](#10-data-lifecycle)
11. [Backup & Recovery](#11-backup--recovery)
12. [Seed Data](#12-seed-data)

---

## 1. Overview

TripCraft v1 is stateless — no database, no saved data. v2 introduces PostgreSQL with pgvector to support:

- **User accounts** — registration, OAuth, profiles
- **Trip persistence** — save, edit, share, delete itineraries
- **RAG embeddings** — vector similarity search for personalization
- **Push tokens** — device registration for notifications
- **Analytics** — view counts, trending destinations

### Design Principles

1. **Single database** — PostgreSQL handles both relational data and vector embeddings (pgvector). No separate vector DB.
2. **JSONB for nested data** — `TravelPlan` is deeply nested (days → places). Store as JSONB rather than normalizing into 10+ tables. Query with Postgres JSON operators when needed.
3. **Async everywhere** — SQLAlchemy 2.0 async engine with `asyncpg` driver.
4. **Soft deletes optional** — Hard delete by default. Users expect "Delete" to mean delete. GDPR compliance requires actual data removal.

---

## 2. Technology Choices

| Component | Choice | Rationale |
|-----------|--------|-----------|
| Database | PostgreSQL 16 | Robust, JSONB support, pgvector extension, well-supported in Python |
| Vector extension | pgvector | Native PG extension, no separate service, cosine similarity search |
| ORM | SQLAlchemy 2.0 (async) | Type-safe, async support, Alembic migrations, mature ecosystem |
| Driver | asyncpg | Fastest async PostgreSQL driver for Python |
| Migrations | Alembic | Integrates with SQLAlchemy ORM, autogenerate from models |
| Connection pooling | SQLAlchemy pool (built-in) | 20 connections, 10 overflow. Use PgBouncer in production if needed |

---

## 3. Schema Diagram

```
┌────────────────────┐       ┌─────────────────────────┐
│      users         │       │        trips             │
├────────────────────┤       ├─────────────────────────┤
│ id (uuid) PK       │──┐    │ id (uuid) PK            │
│ email (unique)      │  │    │ user_id (uuid) FK ──────│── users.id
│ password_hash       │  │    │ city                     │
│ name                │  │    │ country                  │
│ avatar_url          │  │    │ days                     │
│ oauth_provider      │  │    │ plan_data (jsonb)        │
│ oauth_provider_id   │  │    │ preferences (jsonb)      │
│ default_preferences │  │    │ share_id (unique, nullable)│
│ is_public           │  │    │ view_count               │
│ created_at          │  │    │ rating                   │
│ updated_at          │  │    │ travel_start_date        │
└────────────────────┘  │    │ travel_end_date          │
                        │    │ notes (text)             │
                        │    │ created_at               │
┌────────────────────┐  │    │ updated_at               │
│   push_tokens      │  │    └─────────────────────────┘
├────────────────────┤  │
│ id (uuid) PK       │  │    ┌─────────────────────────┐
│ user_id (uuid) FK ─│──┘    │      embeddings         │
│ token (text)       │  │    ├─────────────────────────┤
│ platform (text)    │  │    │ id (uuid) PK            │
│ created_at         │  │    │ user_id (uuid, nullable) FK│── users.id
│ updated_at         │  │    │ source_type (text)       │
└────────────────────┘  │    │ source_id (text)         │
                        │    │ text (text)              │
┌────────────────────┐  │    │ vector (vector(1024))    │
│  oauth_accounts    │  │    │ metadata (jsonb)         │
├────────────────────┤  │    │ created_at               │
│ id (uuid) PK       │  │    │ updated_at               │
│ user_id (uuid) FK ─│──┘    └─────────────────────────┘
│ provider (text)    │
│ provider_id (text) │
│ email (text)       │
│ created_at         │
└────────────────────┘
```

---

## 4. Table Definitions

### 4.1 `users`

Stores registered user accounts.

```sql
CREATE TABLE users (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email               VARCHAR(255) NOT NULL UNIQUE,
    password_hash       VARCHAR(255),          -- NULL for OAuth-only users
    name                VARCHAR(100) NOT NULL,
    avatar_url          TEXT,
    default_preferences JSONB DEFAULT '{}',    -- {food_style, attraction_style, budget, days}
    is_public           BOOLEAN DEFAULT true,  -- whether profile is visible
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_email ON users (email);
```

**Notes:**
- `password_hash` is nullable because OAuth users may never set a password.
- `default_preferences` stores the user's preferred defaults for new trip planning. Structure matches `TravelRequest.preferences`:
  ```json
  {
    "food_style": "local",
    "attraction_style": "historical",
    "budget": "moderate",
    "days": 3
  }
  ```

### 4.2 `oauth_accounts`

Links external OAuth providers to user accounts. Separated from `users` to support multiple OAuth providers per user.

```sql
CREATE TABLE oauth_accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider        VARCHAR(50) NOT NULL,     -- 'google', 'apple'
    provider_id     VARCHAR(255) NOT NULL,    -- Google 'sub', Apple 'sub'
    email           VARCHAR(255),             -- provider email (may differ from users.email)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (provider, provider_id)
);

CREATE INDEX idx_oauth_user ON oauth_accounts (user_id);
CREATE INDEX idx_oauth_lookup ON oauth_accounts (provider, provider_id);
```

**Notes:**
- `ON DELETE CASCADE` — deleting a user removes all their OAuth links.
- The `UNIQUE (provider, provider_id)` constraint prevents the same Google/Apple account from being linked to multiple users.

### 4.3 `trips`

Stores saved travel itineraries.

```sql
CREATE TABLE trips (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    city              VARCHAR(100) NOT NULL,
    country           VARCHAR(100) NOT NULL,
    days              INTEGER NOT NULL,
    plan_data         JSONB NOT NULL,          -- Full TravelPlan object
    preferences       JSONB DEFAULT '{}',      -- TravelRequest.preferences used
    share_id          VARCHAR(12) UNIQUE,      -- NULL = private, set = shared
    view_count        INTEGER DEFAULT 0,
    rating            FLOAT,                   -- User self-rating (1-5)
    travel_start_date DATE,                    -- NULL if dates not specified
    travel_end_date   DATE,
    notes             TEXT,                    -- User's personal notes
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_trips_user ON trips (user_id, created_at DESC);
CREATE INDEX idx_trips_share ON trips (share_id) WHERE share_id IS NOT NULL;
CREATE INDEX idx_trips_public ON trips (view_count DESC) WHERE share_id IS NOT NULL;
CREATE INDEX idx_trips_city ON trips (lower(city));
CREATE INDEX idx_trips_start_date ON trips (travel_start_date) WHERE travel_start_date IS NOT NULL;
```

**`plan_data` JSONB structure** — stores the complete `TravelPlan`:

```json
{
  "city": "Tokyo",
  "country": "Japan",
  "days": 3,
  "summary": "A 3-day exploration of Tokyo...",
  "tips": ["Buy a Suica card...", "..."],
  "map_center": {"lat": 35.6762, "lng": 139.6503},
  "itinerary": [
    {
      "day": 1,
      "date_label": "Day 1 - Asakusa & East Tokyo",
      "morning": [
        {
          "name": "Senso-ji Temple",
          "address": "2-3-1 Asakusa, Taito",
          "lat": 35.7148,
          "lng": 139.7967,
          "rating": 4.7,
          "price_level": null,
          "place_id": "ChIJ8T1GpMGOGGARDYGSgpooDWw",
          "photo_url": "https://maps.googleapis.com/...",
          "types": ["tourist_attraction", "place_of_worship"],
          "description": "Ancient Buddhist temple..."
        }
      ],
      "lunch": { "name": "...", ... },
      "afternoon": [...],
      "dinner": { "name": "...", ... },
      "notes": "Start early to avoid crowds..."
    }
  ]
}
```

**Why JSONB instead of normalized tables?**

| Approach | Pros | Cons |
|----------|------|------|
| JSONB (chosen) | Simple writes, read the whole plan at once, flexible schema, no joins | Cannot FK to individual places, harder to query across trips |
| Normalized (days, places tables) | FK integrity, can query "all restaurants across trips" | Complex joins for plan retrieval, rigid schema, many migrations |

The access pattern (always read/write full plan) strongly favors JSONB. Cross-trip querying (e.g., "most visited restaurants") uses the embedding system instead.

### 4.4 `embeddings`

Vector storage for RAG using pgvector.

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE embeddings (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID REFERENCES users(id) ON DELETE CASCADE,  -- NULL for global knowledge
    source_type VARCHAR(50) NOT NULL,    -- 'user_trip', 'place_knowledge', 'destination'
    source_id   VARCHAR(255) NOT NULL,   -- trip ID, place ID, or destination slug
    text        TEXT NOT NULL,            -- original text that was embedded
    vector      vector(1024) NOT NULL,   -- embedding vector (Voyage-3 = 1024 dims)
    metadata    JSONB DEFAULT '{}',      -- extra context (city, country, categories)
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (source_type, source_id)
);

-- IVFFlat index for approximate nearest neighbor search
CREATE INDEX idx_embeddings_vector ON embeddings
    USING ivfflat (vector vector_cosine_ops) WITH (lists = 100);

CREATE INDEX idx_embeddings_user_type ON embeddings (user_id, source_type);
CREATE INDEX idx_embeddings_source ON embeddings (source_type);
```

**`source_type` values:**

| source_type | user_id | source_id | Description |
|------------|---------|-----------|-------------|
| `user_trip` | Set | Trip UUID | Embedding of a user's saved trip |
| `place_knowledge` | NULL | Place slug | Curated knowledge about a specific place |
| `destination` | NULL | City slug | Destination profile for recommendations |

**Vector index choice:**

| Index Type | Speed | Accuracy | Build Time | Use When |
|-----------|-------|----------|------------|----------|
| IVFFlat (chosen) | Fast | ~95% recall | Moderate | < 1M vectors, good default |
| HNSW | Faster | ~99% recall | Slow, more memory | > 1M vectors, need high recall |
| None (exact) | Slow | 100% | None | < 10K vectors, development |

Start with IVFFlat. Switch to HNSW when embedding count exceeds 500K.

**`metadata` JSONB examples:**

```json
// For user_trip
{"city": "Tokyo", "country": "Japan", "days": 3}

// For destination
{"city": "Kyoto", "country": "Japan", "image_url": "...",
 "reason": "Historical temples and traditional culture",
 "categories": ["historical", "culture", "nature"]}

// For place_knowledge
{"city": "Tokyo", "country": "Japan", "category": "food",
 "best_for": "ramen lovers and sushi enthusiasts"}
```

### 4.5 `push_tokens`

Stores mobile push notification tokens.

```sql
CREATE TABLE push_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token      TEXT NOT NULL,             -- Expo push token
    platform   VARCHAR(20) NOT NULL,      -- 'ios', 'android'
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (user_id, token)
);

CREATE INDEX idx_push_user ON push_tokens (user_id);
```

**Notes:**
- A user can have multiple tokens (multiple devices).
- `UNIQUE (user_id, token)` prevents duplicate registrations.
- Tokens should be cleaned up when they become invalid (Expo returns error on push).

---

## 5. ORM Models

### Base

```python
# app/db/base.py
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy import DateTime, func
from datetime import datetime
import uuid

class Base(DeclarativeBase):
    pass

class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
```

### User

```python
# app/db/orm/user.py
from sqlalchemy import String, Boolean, UUID
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
import uuid

class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    name: Mapped[str] = mapped_column(String(100))
    avatar_url: Mapped[str | None] = mapped_column(String, nullable=True)
    default_preferences: Mapped[dict] = mapped_column(JSONB, default=dict)
    is_public: Mapped[bool] = mapped_column(Boolean, default=True)

    # Relationships
    trips: Mapped[list["Trip"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    oauth_accounts: Mapped[list["OAuthAccount"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    push_tokens: Mapped[list["PushToken"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    def to_response(self) -> dict:
        return {
            "id": str(self.id), "email": self.email, "name": self.name,
            "avatar_url": self.avatar_url, "is_public": self.is_public,
            "default_preferences": self.default_preferences,
            "created_at": self.created_at.isoformat(),
        }
```

### OAuthAccount

```python
# app/db/orm/oauth_account.py
class OAuthAccount(Base, TimestampMixin):
    __tablename__ = "oauth_accounts"

    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID, ForeignKey("users.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(50))        # 'google', 'apple'
    provider_id: Mapped[str] = mapped_column(String(255))    # provider's user ID
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)

    user: Mapped["User"] = relationship(back_populates="oauth_accounts")

    __table_args__ = (UniqueConstraint("provider", "provider_id"),)
```

### Trip

```python
# app/db/orm/trip.py
class Trip(Base, TimestampMixin):
    __tablename__ = "trips"

    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    city: Mapped[str] = mapped_column(String(100))
    country: Mapped[str] = mapped_column(String(100))
    days: Mapped[int] = mapped_column()
    plan_data: Mapped[dict] = mapped_column(JSONB)           # Full TravelPlan
    preferences: Mapped[dict] = mapped_column(JSONB, default=dict)
    share_id: Mapped[str | None] = mapped_column(String(12), unique=True, nullable=True)
    view_count: Mapped[int] = mapped_column(default=0)
    rating: Mapped[float | None] = mapped_column(nullable=True)
    travel_start_date: Mapped[date | None] = mapped_column(nullable=True)
    travel_end_date: Mapped[date | None] = mapped_column(nullable=True)
    notes: Mapped[str | None] = mapped_column(nullable=True)

    user: Mapped["User"] = relationship(back_populates="trips")

    def to_response(self) -> dict:
        return {
            "id": str(self.id), "city": self.city, "country": self.country,
            "days": self.days, "plan": self.plan_data, "preferences": self.preferences,
            "share_id": self.share_id, "view_count": self.view_count,
            "rating": self.rating,
            "travel_start_date": self.travel_start_date.isoformat() if self.travel_start_date else None,
            "travel_end_date": self.travel_end_date.isoformat() if self.travel_end_date else None,
            "notes": self.notes,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
```

### Embedding

```python
# app/db/orm/embedding.py
from pgvector.sqlalchemy import Vector

class Embedding(Base, TimestampMixin):
    __tablename__ = "embeddings"

    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    source_type: Mapped[str] = mapped_column(String(50))     # 'user_trip', 'place_knowledge', 'destination'
    source_id: Mapped[str] = mapped_column(String(255))
    text: Mapped[str] = mapped_column()                       # original text
    vector = mapped_column(Vector(1024))                      # pgvector column
    metadata_: Mapped[dict] = mapped_column("metadata", JSONB, default=dict)

    __table_args__ = (UniqueConstraint("source_type", "source_id"),)
```

### PushToken

```python
# app/db/orm/push_token.py
class PushToken(Base, TimestampMixin):
    __tablename__ = "push_tokens"

    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID, ForeignKey("users.id", ondelete="CASCADE"))
    token: Mapped[str] = mapped_column()
    platform: Mapped[str] = mapped_column(String(20))         # 'ios', 'android'

    user: Mapped["User"] = relationship(back_populates="push_tokens")

    __table_args__ = (UniqueConstraint("user_id", "token"),)
```

---

## 6. Indexes & Performance

### Index Summary

| Table | Index | Type | Purpose |
|-------|-------|------|---------|
| users | `idx_users_email` | B-tree (unique) | Login lookup |
| oauth_accounts | `idx_oauth_lookup` | B-tree (composite) | OAuth login: find user by provider+id |
| trips | `idx_trips_user` | B-tree (composite) | Dashboard: list user's trips sorted by date |
| trips | `idx_trips_share` | B-tree (partial) | Share link lookup (only indexed where share_id IS NOT NULL) |
| trips | `idx_trips_public` | B-tree (partial) | Explore page: public trips sorted by views |
| trips | `idx_trips_city` | B-tree (expression) | Search trips by city (case-insensitive) |
| trips | `idx_trips_start_date` | B-tree (partial) | Reminder job: find trips starting on a date |
| embeddings | `idx_embeddings_vector` | IVFFlat | Vector similarity search |
| embeddings | `idx_embeddings_user_type` | B-tree (composite) | Filter embeddings by user + type |
| push_tokens | `idx_push_user` | B-tree | Find user's push tokens for notifications |

### JSONB Query Performance

For rare cross-trip queries on `plan_data`:

```sql
-- Find all trips that visited a specific place (by name)
SELECT id, city FROM trips
WHERE plan_data @> '{"itinerary": [{"morning": [{"name": "Senso-ji Temple"}]}]}';

-- GIN index for JSONB containment queries (add only if needed)
CREATE INDEX idx_trips_plan_data ON trips USING GIN (plan_data jsonb_path_ops);
```

The GIN index is **not created by default** — add it only if cross-trip querying becomes a real need. For personalization, the embedding system is the primary search mechanism.

### Connection Pool Settings

```python
engine = create_async_engine(
    settings.database_url,
    pool_size=20,          # Steady-state connections
    max_overflow=10,       # Burst connections (total max: 30)
    pool_pre_ping=True,    # Validate connections before use
    pool_recycle=3600,     # Recycle connections every hour
)
```

**Production with PgBouncer:**

For > 50 concurrent connections, add PgBouncer in front of PostgreSQL:

```
App (30 connections) → PgBouncer (connection multiplexer) → PostgreSQL (10 connections)
```

Configure SQLAlchemy with `pool_size=1, max_overflow=0` when using PgBouncer in transaction mode (PgBouncer handles pooling).

---

## 7. Vector Storage (pgvector)

### Setup

```sql
-- Enable pgvector extension (requires pgvector installed on PostgreSQL)
CREATE EXTENSION IF NOT EXISTS vector;
```

Docker image with pgvector pre-installed:

```yaml
# docker-compose.yml
services:
  db:
    image: pgvector/pgvector:pg16    # PostgreSQL 16 with pgvector
```

### Embedding Dimensions

| Model | Dimensions | Notes |
|-------|-----------|-------|
| Voyage-3 | 1024 | Default. Good balance of quality and size |
| Voyage-3-lite | 512 | Faster, lower quality, half the storage |
| text-embedding-3-small (OpenAI) | 1536 | Alternative if switching providers |

The `vector(1024)` column size matches the default `voyage-3` model. If changing models, update both `config.py` `embedding_dimensions` and the column definition via migration.

### Similarity Search Queries

```sql
-- Find 5 most similar user trips
SELECT id, text, metadata,
       1 - (vector <=> $1::vector) AS similarity  -- cosine similarity
FROM embeddings
WHERE user_id = $2 AND source_type = 'user_trip'
ORDER BY vector <=> $1::vector
LIMIT 5;

-- Find similar destinations (global, no user filter)
SELECT id, text, metadata,
       1 - (vector <=> $1::vector) AS similarity
FROM embeddings
WHERE source_type = 'destination'
ORDER BY vector <=> $1::vector
LIMIT 10;
```

`<=>` is pgvector's cosine distance operator. Lower distance = more similar. We convert to similarity score with `1 - distance`.

### SQLAlchemy Vector Queries

```python
from pgvector.sqlalchemy import Vector

# In EmbeddingRepository
async def similarity_search(self, vector: list[float], filters: dict, top_k: int = 5):
    query = (
        select(
            Embedding,
            Embedding.vector.cosine_distance(vector).label("distance")
        )
        .order_by("distance")
        .limit(top_k)
    )

    if "user_id" in filters:
        query = query.where(Embedding.user_id == filters["user_id"])
    if "source_type" in filters:
        query = query.where(Embedding.source_type == filters["source_type"])

    result = await self.session.execute(query)
    return [
        EmbeddingResult(
            text=row.Embedding.text,
            score=1 - row.distance,
            metadata=row.Embedding.metadata_,
        )
        for row in result
    ]
```

### Vector Index Maintenance

IVFFlat index requires periodic reindexing as data grows:

```sql
-- Reindex when data distribution changes significantly
REINDEX INDEX idx_embeddings_vector;
```

The `lists` parameter (set to 100) should be roughly `sqrt(row_count)`. Adjust via migration when embedding count grows:
- < 10K rows: `lists = 100`
- 10K–100K rows: `lists = 316`
- 100K–1M rows: `lists = 1000`

---

## 8. Migration Strategy

### Alembic Setup

```bash
cd backend
alembic init app/db/migrations
```

Configure `alembic.ini`:
```ini
[alembic]
script_location = app/db/migrations
sqlalchemy.url = postgresql+asyncpg://tripcraft:tripcraft@localhost:5432/tripcraft
```

Configure `env.py` for async:
```python
# app/db/migrations/env.py
from app.db.base import Base
from app.db.orm import user, trip, embedding, push_token, oauth_account  # import all models

target_metadata = Base.metadata
```

### Migration Workflow

```bash
# After changing ORM models:
alembic revision --autogenerate -m "description of change"

# Review the generated migration in app/db/migrations/versions/
# ALWAYS review autogenerated migrations before applying

# Apply to database:
alembic upgrade head

# Rollback one step:
alembic downgrade -1

# Show current version:
alembic current

# Show migration history:
alembic history
```

### Initial Migration

The first migration creates all tables + pgvector extension:

```python
# app/db/migrations/versions/001_initial.py
def upgrade():
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table("users", ...)
    op.create_table("oauth_accounts", ...)
    op.create_table("trips", ...)
    op.create_table("embeddings", ...)
    op.create_table("push_tokens", ...)

    # Create indexes
    ...

def downgrade():
    op.drop_table("push_tokens")
    op.drop_table("embeddings")
    op.drop_table("trips")
    op.drop_table("oauth_accounts")
    op.drop_table("users")
```

### Migration Rules

1. **Never edit applied migrations.** Create a new migration instead.
2. **Always review autogenerated migrations.** Alembic may miss some changes (e.g., custom indexes, enum types).
3. **Test migrations on a copy** before applying to production.
4. **Include both upgrade and downgrade** in every migration.
5. **Run migrations in deploy pipeline** before starting the app: `alembic upgrade head`.

---

## 9. Query Patterns

### Dashboard: List User's Trips

```python
# Most frequent query — user opens their dashboard
SELECT id, city, country, days, share_id, view_count, rating,
       travel_start_date, created_at,
       plan_data->'map_center' AS map_center,
       plan_data->'summary' AS summary,
       plan_data->'itinerary'->0->'morning'->0->'photo_url' AS hero_image
FROM trips
WHERE user_id = $1
ORDER BY created_at DESC
OFFSET $2 LIMIT $3;
```

The JSONB operators (`->`, `->>`) extract specific fields without loading the entire `plan_data` into memory. This is important for the dashboard where we only need summary info.

### Trip Detail: Full Plan

```python
# Load everything — user views a specific trip
SELECT * FROM trips WHERE id = $1 AND user_id = $2;
```

Single row, full `plan_data` JSONB. This is the read pattern for Trip Detail view.

### Public Trip: Share Link

```python
SELECT * FROM trips WHERE share_id = $1;
-- Also increment view count:
UPDATE trips SET view_count = view_count + 1 WHERE share_id = $1;
```

### Explore: Public Trips (Paginated)

```python
SELECT t.id, t.city, t.country, t.days, t.share_id, t.view_count, t.rating,
       t.created_at, u.name AS author_name, u.avatar_url
FROM trips t
JOIN users u ON t.user_id = u.id
WHERE t.share_id IS NOT NULL
ORDER BY t.view_count DESC
OFFSET $1 LIMIT $2;
```

### Trending Destinations

```python
-- Most-planned cities in the last 30 days
SELECT city, country, COUNT(*) AS trip_count
FROM trips
WHERE created_at > now() - interval '30 days'
GROUP BY city, country
ORDER BY trip_count DESC
LIMIT 10;
```

### Trip Reminders

```python
-- Trips starting tomorrow (for push notification job)
SELECT t.*, u.id AS user_id
FROM trips t
JOIN users u ON t.user_id = u.id
WHERE t.travel_start_date = $1  -- tomorrow's date
  AND t.travel_start_date IS NOT NULL;
```

### RAG: Similarity Search

```python
-- Find similar trips from user history
SELECT text, metadata, 1 - (vector <=> $1::vector) AS similarity
FROM embeddings
WHERE user_id = $2 AND source_type = 'user_trip'
ORDER BY vector <=> $1::vector
LIMIT 3;
```

---

## 10. Data Lifecycle

### Trip Creation Flow

```
1. User generates plan via SSE stream → plan in memory
2. User clicks "Save" → POST /api/trips
3. Trip row created with plan_data JSONB
4. Background: generate embedding → INSERT into embeddings table
5. Trip appears on dashboard
```

### Trip Sharing Flow

```
1. User clicks "Share" → POST /api/trips/:id/share
2. Generate 8-char base62 share_id → UPDATE trips SET share_id = ...
3. Return URL: https://tripcraft.app/trip/{share_id}
4. Public visitors access via GET /api/trips/public/{share_id}
5. Each view increments view_count
```

### Account Deletion (GDPR)

```python
async def delete_user(user_id: str):
    """Delete user and ALL associated data."""
    # CASCADE handles: trips, oauth_accounts, push_tokens, embeddings
    await session.execute(delete(User).where(User.id == user_id))
    await session.commit()
```

The `ON DELETE CASCADE` foreign keys ensure all user data is removed in a single operation.

### Data Export

```python
async def export_user_data(user_id: str) -> dict:
    """Export all user data as JSON (GDPR right to portability)."""
    user = await user_repo.get_by_id(user_id)
    trips = await trip_repo.list_by_user(user_id, limit=1000)
    return {
        "user": user.to_response(),
        "trips": [t.to_response() for t in trips],
        "exported_at": datetime.utcnow().isoformat(),
    }
```

---

## 11. Backup & Recovery

### Backup Strategy

| Type | Frequency | Retention | Method |
|------|-----------|----------|--------|
| Full backup | Daily at 3 AM UTC | 30 days | `pg_dump` or cloud provider automated |
| WAL archiving | Continuous | 7 days | Point-in-time recovery |
| Embedding export | Weekly | 4 weeks | Separate dump of embeddings table |

### Local Development Backup

```bash
# Full backup
pg_dump -h localhost -U tripcraft tripcraft > backup_$(date +%Y%m%d).sql

# Restore
psql -h localhost -U tripcraft tripcraft < backup_20260224.sql
```

### Production (Cloud)

Use managed PostgreSQL (AWS RDS, GCP Cloud SQL, Supabase) with:
- Automated daily snapshots
- Point-in-time recovery (PITR) via WAL archiving
- Cross-region replica for disaster recovery

---

## 12. Seed Data

### Development Seed Script

```python
# scripts/seed.py
"""Populate database with development data."""
import asyncio
from app.db.engine import async_session_factory
from app.db.orm.user import User
from app.db.orm.trip import Trip
from app.db.orm.embedding import Embedding

SEED_DESTINATIONS = [
    {"city": "Tokyo", "country": "Japan", "known_for": "Temples, ramen, anime, technology",
     "best_season": "Spring (cherry blossoms) and Autumn",
     "categories": ["foodie", "culture", "technology"]},
    {"city": "Paris", "country": "France", "known_for": "Art, cuisine, architecture, romance",
     "best_season": "Spring and early Autumn",
     "categories": ["historical", "foodie", "art"]},
    {"city": "Bali", "country": "Indonesia", "known_for": "Beaches, temples, rice terraces, surfing",
     "best_season": "April to October (dry season)",
     "categories": ["beach", "nature", "adventure"]},
    # ... more destinations
]

async def seed():
    async with async_session_factory() as session:
        # Create test user
        user = User(email="demo@tripcraft.app", password_hash="...", name="Demo User")
        session.add(user)

        # Seed destination embeddings for recommendations
        for dest in SEED_DESTINATIONS:
            text = destination_to_text(dest)
            vector = await generate_embedding(text)
            emb = Embedding(
                source_type="destination",
                source_id=f"{dest['city'].lower()}-{dest['country'].lower()}",
                text=text,
                vector=vector,
                metadata_=dest,
            )
            session.add(emb)

        await session.commit()
        print(f"Seeded {len(SEED_DESTINATIONS)} destinations")

asyncio.run(seed())
```

### Running Seeds

```bash
cd backend
source venv/bin/activate

# Apply migrations first
alembic upgrade head

# Run seed script
python scripts/seed.py
```

### Production Seed

Only the destination knowledge base needs seeding in production. User data is created organically.

```bash
# Seed destinations only (no test users)
python scripts/seed_destinations.py
```

The destination list should be curated (50–200 popular destinations) with rich descriptions to power the recommendation system.
