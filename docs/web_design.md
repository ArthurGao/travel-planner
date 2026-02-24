# TripCraft v2 — Web Frontend Design

> React 18 + Vite + Tailwind CSS + Zustand + React Router

---

## Table of Contents

1. [Overview](#1-overview)
2. [Page Architecture](#2-page-architecture)
3. [Routing Structure](#3-routing-structure)
4. [Authentication Flow](#4-authentication-flow)
5. [Landing Page](#5-landing-page)
6. [Trip Dashboard](#6-trip-dashboard)
7. [Trip Planner (Enhanced)](#7-trip-planner-enhanced)
8. [Trip Detail / View](#8-trip-detail--view)
9. [Explore & Discover](#9-explore--discover)
10. [User Profile & Settings](#10-user-profile--settings)
11. [Shared Trip Page](#11-shared-trip-page)
12. [State Management](#12-state-management)
13. [API Client Layer](#13-api-client-layer)
14. [Component Library](#14-component-library)
15. [Responsive Design](#15-responsive-design)
16. [Error Handling & Loading States](#16-error-handling--loading-states)
17. [Performance Optimization](#17-performance-optimization)

---

## 1. Overview

The v2 web frontend evolves from a single-page itinerary generator into a full dashboard application. Users can sign up, plan trips, save and revisit them, share trips via public links, and receive personalized recommendations based on travel history.

### Key Changes from v1

| Area | v1 (Current) | v2 |
|------|-------------|-----|
| Pages | Single page (`HomePage`) | 8+ pages with React Router |
| Auth | None | JWT + Google/Apple OAuth |
| State | Single Zustand store | Multiple domain stores |
| Data | Stateless, one-shot | Persistent trips, user profiles |
| Maps | Single day view | Multi-day route lines, saved place pins |
| Personalization | None | RAG-powered recommendations from past trips |

---

## 2. Page Architecture

```
App.tsx
├── PublicLayout
│   ├── /                    → LandingPage
│   ├── /login               → LoginPage
│   ├── /signup              → SignupPage
│   ├── /trip/:shareId       → SharedTripPage (public, read-only)
│   └── /explore             → ExplorePage (browsable without auth)
│
├── AuthLayout (requires JWT)
│   ├── /dashboard           → DashboardPage
│   ├── /plan                → PlannerPage (enhanced v1 flow)
│   ├── /trip/:tripId        → TripDetailPage (owner view)
│   ├── /trip/:tripId/edit   → TripEditPage
│   ├── /profile             → ProfilePage
│   └── /settings            → SettingsPage
│
└── Components (shared)
    ├── Navbar               → Auth-aware top navigation
    ├── Footer               → Links, social, copyright
    ├── AuthGuard            → Redirect to /login if unauthenticated
    └── ErrorBoundary        → Per-route error catching
```

---

## 3. Routing Structure

### Route Definitions

```typescript
// src/router.tsx
const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <RootErrorBoundary />,
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'signup', element: <SignupPage /> },
      { path: 'trip/:shareId', element: <SharedTripPage /> },
      { path: 'explore', element: <ExplorePage /> },
    ],
  },
  {
    element: <AuthLayout />,    // wraps children with AuthGuard
    children: [
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'plan', element: <PlannerPage /> },
      { path: 'trip/:tripId', element: <TripDetailPage /> },
      { path: 'trip/:tripId/edit', element: <TripEditPage /> },
      { path: 'profile', element: <ProfilePage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
])
```

### AuthGuard Component

```typescript
// src/components/AuthGuard.tsx
function AuthGuard({ children }: { children: React.ReactNode }) {
  const { token, isLoading } = useAuthStore()
  const location = useLocation()

  if (isLoading) return <FullPageSpinner />
  if (!token) return <Navigate to="/login" state={{ from: location }} replace />

  return <>{children}</>
}
```

On login success, redirect back to `state.from` (the originally requested page).

---

## 4. Authentication Flow

### Login Page

```
┌─────────────────────────────────┐
│         Welcome back            │
│                                 │
│  ┌───────────────────────────┐  │
│  │  Continue with Google     │  │
│  └───────────────────────────┘  │
│  ┌───────────────────────────┐  │
│  │  Continue with Apple      │  │
│  └───────────────────────────┘  │
│                                 │
│  ──────── or ────────           │
│                                 │
│  Email    [________________]    │
│  Password [________________]    │
│                                 │
│  [        Sign In          ]    │
│                                 │
│  Don't have an account? Sign up │
│  Forgot password?               │
└─────────────────────────────────┘
```

### OAuth Flow (Google Example)

```
1. User clicks "Continue with Google"
2. Frontend opens Google OAuth consent screen
3. Google redirects to /api/auth/google/callback with auth code
4. Backend exchanges code for Google tokens
5. Backend creates/finds user, issues JWT
6. Frontend stores JWT in memory (Zustand) + httpOnly refresh cookie
7. Redirect to /dashboard
```

### Token Management

```typescript
// src/store/authStore.ts
interface AuthStore {
  user: User | null
  token: string | null        // access token (short-lived, 15min)
  isLoading: boolean

  login: (email: string, password: string) => Promise<void>
  loginWithGoogle: () => Promise<void>
  loginWithApple: () => Promise<void>
  signup: (email: string, password: string, name: string) => Promise<void>
  logout: () => void
  refreshToken: () => Promise<void>  // uses httpOnly cookie
}
```

**Access token:** Stored in Zustand (memory only). Short-lived (15 minutes). Sent as `Authorization: Bearer <token>` header.

**Refresh token:** httpOnly cookie set by backend. Used to silently refresh access token. Not accessible to JavaScript (XSS-safe).

**On app load:** Call `refreshToken()` to restore session from cookie. If it fails, user is not authenticated.

---

## 5. Landing Page

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Logo   [Explore]  [Pricing]              [Login] [Sign Up]  │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│        Plan your perfect trip with AI                        │
│        TripCraft builds personalized itineraries             │
│        using real-time data and learns your style.           │
│                                                              │
│        ┌─────────────────────────────────┐                   │
│        │ Where do you want to go? [Plan] │                   │
│        └─────────────────────────────────┘                   │
│                                                              │
│        ┌────────┐  ┌────────┐  ┌────────┐                   │
│        │  Tokyo │  │  Paris │  │ Barcelona│                  │
│        │ 3 days │  │ 4 days │  │  5 days │                   │
│        │ ★★★★★  │  │ ★★★★☆  │  │ ★★★★★  │                   │
│        └────────┘  └────────┘  └────────┘                   │
│        Featured community trips                              │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│  How It Works                                                │
│  1. Tell us where → 2. AI plans → 3. Enjoy your trip         │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│  "TripCraft planned my Tokyo trip better than I could..."    │
│   — Testimonial section                                      │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│  Footer: About · Privacy · Terms · GitHub                    │
└──────────────────────────────────────────────────────────────┘
```

### Hero Quick-Plan Input

The hero section includes an inline city input. If the user is unauthenticated, clicking "Plan" redirects to `/signup` with the city pre-filled in query params (`/signup?city=Tokyo`). After signup, they are taken directly to `/plan?city=Tokyo`.

### Featured Trips

Fetch `GET /api/trips/featured` — returns 6 publicly shared trips with highest ratings. Each card links to `/trip/:shareId`.

---

## 6. Trip Dashboard

The authenticated user's home screen. Shows all saved trips + quick-plan entry.

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Logo   [Dashboard]  [Explore]  [Plan]        [Avatar ▼]     │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│  Welcome back, {name}         [+ Plan New Trip]              │
│                                                              │
│  ┌─ AI Suggestions ─────────────────────────────────────┐    │
│  │ Based on your past trips, you might enjoy:            │    │
│  │ ┌──────────┐ ┌──────────┐ ┌──────────┐              │    │
│  │ │ Kyoto    │ │ Florence │ │ Bangkok  │              │    │
│  │ │ "Similar │ │ "You love│ │ "Great   │              │    │
│  │ │  to your │ │  history │ │  street  │              │    │
│  │ │  Tokyo"  │ │  spots"  │ │  food"   │              │    │
│  │ └──────────┘ └──────────┘ └──────────┘              │    │
│  └───────────────────────────────────────────────────────┘    │
│                                                              │
│  My Trips                    [Grid ▫] [List ≡] [Sort ▼]     │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐                     │
│  │  Tokyo   │ │  Paris   │ │  London  │                     │
│  │  3 days  │ │  4 days  │ │  3 days  │                     │
│  │  Jan 2026│ │  Dec 2025│ │  Nov 2025│                     │
│  │ [View] [Share] │ ...                                      │
│  └──────────┘                                                │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

### AI Suggestions Section

Calls `GET /api/recommendations` — backend uses RAG to find destinations similar to user's past trips. The recommendation engine embeds the user's trip history and retrieves similar destinations from the place knowledge base.

### Trip Cards

Each card shows:
- City + country with hero image (first place photo or gradient fallback)
- Number of days
- Creation date
- Quick actions: View, Share (generates public link), Delete

### Data Fetching

```typescript
// On dashboard mount
const { data: trips } = useSWR('/api/trips', fetchWithAuth)
const { data: recommendations } = useSWR('/api/recommendations', fetchWithAuth)
```

Use SWR (or TanStack Query) for server state caching, deduplication, and background revalidation. Keep Zustand for client-only UI state.

---

## 7. Trip Planner (Enhanced)

Evolves the current `HomePage` flow with additional inputs and personalization.

### Enhanced Search Form

```
┌──────────────────────────────────────────────────────────────┐
│  Plan Your Trip                                              │
│                                                              │
│  Destination                                                 │
│  ┌──────────────────────────────────────────┐                │
│  │ City [autocomplete dropdown]             │                │
│  └──────────────────────────────────────────┘                │
│                                                              │
│  Duration        Budget                                      │
│  [2] [3] [4] [5] days    [$] [$$] [$$$] [$$$$]              │
│                                                              │
│  Travel Dates (optional)                                     │
│  ┌─────────────┐  ┌─────────────┐                            │
│  │ Start date  │  │ End date    │                            │
│  └─────────────┘  └─────────────┘                            │
│                                                              │
│  Food Preferences          Attraction Style                  │
│  [Local] [Fine dining]     [Historical] [Nature]             │
│  [Street food] [Cafes]     [Museums] [Shopping]              │
│  [Vegetarian] [Halal]      [Nightlife] [Adventure]           │
│                                                              │
│  ┌─ Past Trip Insight ──────────────────────────────────┐    │
│  │ "You loved ramen spots in Tokyo. We'll prioritize     │    │
│  │  similar local noodle restaurants."                    │    │
│  └───────────────────────────────────────────────────────┘    │
│                                                              │
│  [Generate Itinerary →]                                      │
└──────────────────────────────────────────────────────────────┘
```

### New Features

**City autocomplete:** Calls `GET /api/search/places?query=<input>&type=city` with debounced input. Dropdown shows matching cities with country flags.

**Travel dates:** Optional. When provided, weather data is fetched for the specific dates (forecast API instead of current weather).

**Multi-select preferences:** Tag-style buttons. Stored in `preferences` dict.

**Past trip insight:** If the user has prior trips, calls `GET /api/personalization/insight?city=<city>` — backend RAG returns a one-sentence insight about what the user would enjoy based on their history.

### Planning Flow (Same SSE Pattern)

The SSE streaming flow remains the same, with one additional step:

```
idle → personalizing → weather → places → planning → done | error
```

The new `personalizing` step calls the RAG engine to retrieve relevant past trip context before the main pipeline runs.

---

## 8. Trip Detail / View

Full-screen trip view for saved trips. Replaces the inline results display from v1.

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  ← Back to Dashboard    Tokyo, Japan — 3 Days               │
│                         Jan 15–17, 2026                      │
│                         [Share] [Edit] [Download PDF]        │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌─────────────────────────────┬────────────────────────┐    │
│  │                             │                        │    │
│  │  Summary & Tips Panel       │   Google Map            │    │
│  │                             │   (sticky, shows all    │    │
│  │  [Day 1] [Day 2] [Day 3]   │    days or selected     │    │
│  │                             │    day with route       │    │
│  │  ☀ Morning                  │    lines)               │    │
│  │  ├─ Senso-ji Temple         │                        │    │
│  │  ├─ Nakamise Shopping       │   ┌──────────────┐     │    │
│  │  │                          │   │ 1•──2•──3•   │     │    │
│  │  🍜 Lunch                   │   │      │       │     │    │
│  │  ├─ Ramen Street            │   │     4•──5•   │     │    │
│  │  │                          │   └──────────────┘     │    │
│  │  🌅 Afternoon               │                        │    │
│  │  ├─ TeamLab Borderless      │   Legend:               │    │
│  │  │                          │   🔵 Attraction         │    │
│  │  🍽 Dinner                  │   🟠 Restaurant         │    │
│  │  ├─ Sushi Saito             │   ── Walking route     │    │
│  │                             │                        │    │
│  └─────────────────────────────┴────────────────────────┘    │
│                                                              │
│  ┌─ Notes ──────────────────────────────────────────────┐    │
│  │ User's personal notes for this trip (editable)        │    │
│  └───────────────────────────────────────────────────────┘    │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

### Enhanced Map Features (v2)

- **Route lines:** Google Directions API polylines connecting day stops in order
- **All-days view:** Toggle to see all days' markers with color-coded day numbers
- **Click marker → scroll itinerary:** Bidirectional linking (card click → map pan, marker click → scroll to card)
- **Street View preview:** Click a place → small Street View thumbnail in info window

### Trip Actions

- **Share:** Generates a public share link (`/trip/:shareId`). Copies to clipboard.
- **Edit:** Opens `TripEditPage` — allows reordering places, swapping restaurants, adding notes per place.
- **Download PDF:** Client-side PDF generation (html2canvas + jsPDF) with itinerary + map screenshot.
- **Regenerate day:** Button per day tab → calls `POST /api/trips/:id/regenerate-day` with day number.

---

## 9. Explore & Discover

Public page (no auth required) for browsing community trips and destinations.

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Explore Destinations                                        │
│                                                              │
│  Search: [________________________] [Search]                 │
│                                                              │
│  Trending: [Tokyo] [Paris] [Bali] [NYC] [Barcelona]         │
│                                                              │
│  ┌─ Popular Trips ──────────────────────────────────────┐    │
│  │ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ │    │
│  │ │  Tokyo   │ │  Rome    │ │  Bali    │ │  London  │ │    │
│  │ │  by @jen │ │  by @max │ │  by @sam │ │  by @li  │ │    │
│  │ │  ★4.8    │ │  ★4.9    │ │  ★4.7    │ │  ★4.6    │ │    │
│  │ │ 124 views│ │ 89 views │ │ 201 views│ │ 156 views│ │    │
│  │ └──────────┘ └──────────┘ └──────────┘ └──────────┘ │    │
│  │                                    [Load more...]     │    │
│  └───────────────────────────────────────────────────────┘    │
│                                                              │
│  ┌─ Destinations by Category ───────────────────────────┐    │
│  │ 🏖 Beach    🏛 Historical    🍜 Foodie    🏔 Adventure │    │
│  │ ┌──────┐   ┌──────┐        ┌──────┐     ┌──────┐    │    │
│  │ │Bali  │   │Rome  │        │Tokyo │     │Zurich│    │    │
│  │ │Maldiv│   │Athens│        │Bangkok│    │Queenst│   │    │
│  │ └──────┘   └──────┘        └──────┘     └──────┘    │    │
│  └───────────────────────────────────────────────────────┘    │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

### Data Sources

- **Popular trips:** `GET /api/trips/public?sort=views&limit=12` — paginated, sorted by views or rating
- **Trending destinations:** `GET /api/destinations/trending` — aggregated from recent trip creations
- **Category search:** `GET /api/trips/public?category=foodie` — trips tagged by their preference types

---

## 10. User Profile & Settings

### Profile Page (`/profile`)

```
┌──────────────────────────────────────────────────────────────┐
│  ┌─────┐                                                     │
│  │ AVA │  Arthur G.                                          │
│  │ TAR │  Member since Jan 2026                              │
│  └─────┘  12 trips · 4 countries                             │
│                                                              │
│  Travel Stats                                                │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐               │
│  │ 12 Trips   │ │ 4 Countries│ │ 36 Days    │               │
│  │ planned    │ │ visited    │ │ of travel  │               │
│  └────────────┘ └────────────┘ └────────────┘               │
│                                                              │
│  Favorite Cuisines: 🍜 Ramen  🍣 Sushi  🥐 Pastries         │
│  Favorite Activities: 🏛 Temples  🎨 Museums  🌃 Night views │
│                                                              │
│  Public Trips                                                │
│  ┌──────────┐ ┌──────────┐                                   │
│  │ Tokyo    │ │ Paris    │                                   │
│  └──────────┘ └──────────┘                                   │
└──────────────────────────────────────────────────────────────┘
```

Travel stats and favorite categories are computed from trip history by the backend.

### Settings Page (`/settings`)

- **Account:** Change name, email, password
- **Preferences:** Default trip duration, budget level, food/attraction preferences (pre-fill on new trips)
- **Privacy:** Toggle trip visibility (public/private by default)
- **Connected accounts:** Link/unlink Google, Apple
- **Data:** Export all trips (JSON), delete account

---

## 11. Shared Trip Page

Public, read-only view of a shared trip. Accessible without authentication at `/trip/:shareId`.

Same layout as Trip Detail but:
- No Edit/Delete/Regenerate buttons
- Shows author name and avatar
- "Plan a similar trip" CTA → `/plan?city=<city>&days=<days>` (redirects to signup if not authenticated)
- View counter incremented on load

---

## 12. State Management

### Store Split

v2 splits the single Zustand store into domain stores:

```typescript
// src/store/authStore.ts    — user, token, login/logout
// src/store/tripStore.ts    — current trip being planned (SSE state)
// src/store/dashboardStore.ts — trip list, recommendations, filters
// src/store/uiStore.ts      — theme, sidebar state, toast notifications
```

### Server State vs Client State

| Category | Tool | Examples |
|----------|------|---------|
| Server state | SWR or TanStack Query | Trip list, recommendations, public trips |
| Client UI state | Zustand | Selected day, map focus, sidebar open, toast queue |
| Auth state | Zustand + httpOnly cookie | User object, access token |
| Form state | Local `useState` | Search form inputs, settings form |

**Rule:** If data comes from the server and needs caching/revalidation, use SWR. If it's UI-only state, use Zustand. Never duplicate server data in Zustand.

---

## 13. API Client Layer

### Authenticated Fetch Wrapper

```typescript
// src/utils/apiClient.ts
class ApiClient {
  private baseUrl: string

  async fetch<T>(path: string, options?: RequestInit): Promise<T> {
    const token = useAuthStore.getState().token
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options?.headers,
      },
      credentials: 'include',  // send httpOnly refresh cookie
    })

    if (res.status === 401) {
      // Try silent refresh
      await useAuthStore.getState().refreshToken()
      return this.fetch<T>(path, options)  // retry once
    }

    if (!res.ok) throw new ApiError(res.status, await res.json())
    return res.json()
  }

  // SSE stream with auth
  async stream(path: string, body: object, callbacks: StreamCallbacks): Promise<void> {
    // Same as v1 generatePlanStream but with auth headers
  }
}

export const api = new ApiClient()
```

### SWR Integration

```typescript
// src/hooks/useTrips.ts
function useTrips() {
  return useSWR<Trip[]>('/api/trips', (url) => api.fetch(url))
}

function useTrip(id: string) {
  return useSWR<Trip>(`/api/trips/${id}`, (url) => api.fetch(url))
}

function useRecommendations() {
  return useSWR<Recommendation[]>('/api/recommendations', (url) => api.fetch(url))
}
```

---

## 14. Component Library

### Shared Components

```
src/components/
├── ui/                      # Primitives
│   ├── Button.tsx           # Variants: primary, secondary, ghost, danger
│   ├── Input.tsx            # Text, email, password with validation states
│   ├── Card.tsx             # Base card with image, title, meta slots
│   ├── Badge.tsx            # Tag badges for preferences
│   ├── Avatar.tsx           # User avatar with fallback initials
│   ├── Modal.tsx            # Dialog overlay
│   ├── Toast.tsx            # Notification toasts
│   ├── Spinner.tsx          # Loading indicators
│   ├── Skeleton.tsx         # Content placeholder during loading
│   └── Dropdown.tsx         # Menu dropdown
│
├── trip/                    # Trip-specific
│   ├── TripCard.tsx         # Dashboard trip card
│   ├── PlaceCard.tsx        # Enhanced from v1
│   ├── DayItinerary.tsx     # Enhanced from v1
│   ├── DayTabs.tsx          # Day selector tabs
│   ├── MapView.tsx          # Enhanced with routes
│   ├── TipsPanel.tsx        # From v1
│   ├── PlanningProgress.tsx # From v1
│   └── SearchForm.tsx       # Enhanced with autocomplete
│
├── auth/                    # Auth components
│   ├── LoginForm.tsx
│   ├── SignupForm.tsx
│   ├── OAuthButtons.tsx
│   └── ForgotPasswordForm.tsx
│
└── layout/                  # Layout components
    ├── Navbar.tsx
    ├── Footer.tsx
    ├── Sidebar.tsx
    └── PageContainer.tsx
```

---

## 15. Responsive Design

### Breakpoints (Tailwind defaults)

| Breakpoint | Width | Layout |
|-----------|-------|--------|
| `sm` | 640px | Single column, stacked cards |
| `md` | 768px | 2-column card grid |
| `lg` | 1024px | Sidebar + content, 3/5 + 2/5 split |
| `xl` | 1280px | Full dashboard layout |

### Mobile-First Patterns

- **Map:** Full-width below itinerary on mobile (`lg:col-span-2`), sticky sidebar on desktop
- **Navigation:** Hamburger menu on mobile, full navbar on desktop
- **Trip cards:** Single column on mobile, 2-col on `md`, 3-col on `lg`
- **Day tabs:** Horizontal scrollable on mobile
- **Search form:** Stacked fields on mobile, 2-column grid on desktop

---

## 16. Error Handling & Loading States

### Error Boundary Hierarchy

```
RootErrorBoundary          → catches router errors, shows full-page error
  └── RouteErrorBoundary   → catches per-page errors, shows retry button
       └── Component try/catch → catches component-level errors, shows inline fallback
```

### Loading State Patterns

| State | Component | Display |
|-------|-----------|---------|
| Initial page load | Skeleton components | Gray placeholder blocks matching content shape |
| Trip generation | PlanningProgress | Step-by-step with animated indicators |
| Data fetching | Spinner or skeleton | Contextual to the section loading |
| Image loading | Gradient placeholder | Blue-to-indigo gradient (from v1) |
| Auth checking | FullPageSpinner | Centered spinner while checking token |

### Error Recovery

- **Network error:** Toast notification + retry button
- **401 Unauthorized:** Silent token refresh → retry. If refresh fails → redirect to login
- **404 Trip not found:** "Trip not found" page with link to dashboard
- **500 Server error:** Error page with "Report issue" link
- **SSE stream error:** Inline error with "Try again" button (same as v1)

---

## 17. Performance Optimization

### Code Splitting

```typescript
// Lazy-load pages
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const PlannerPage = lazy(() => import('./pages/PlannerPage'))
const ExplorePage = lazy(() => import('./pages/ExplorePage'))
```

Each page is a separate chunk. The landing page loads fast; dashboard and planner chunks load on navigation.

### Google Maps Lazy Loading

Preserve the v1 pattern: `@googlemaps/js-api-loader` loads the Maps SDK only when `MapView` mounts. Users who never view a map never download the SDK.

### Image Optimization

- Trip card images: Use Google Places photo URL with `maxwidth=400` (already in v1)
- Lazy load images below the fold: `<img loading="lazy" />`
- Gradient fallback prevents layout shift when images are missing

### SWR Cache Strategy

```typescript
// Global SWR config
<SWRConfig value={{
  revalidateOnFocus: false,     // don't refetch on tab switch
  dedupingInterval: 60000,      // dedup same requests within 60s
  errorRetryCount: 3,
}}>
```
