# TripCraft v2 — Mobile App Design

> React Native (Expo) + TypeScript + Zustand + React Navigation

---

## Table of Contents

1. [Overview](#1-overview)
2. [Technology Stack](#2-technology-stack)
3. [Code Sharing Strategy](#3-code-sharing-strategy)
4. [Navigation Structure](#4-navigation-structure)
5. [Authentication Screens](#5-authentication-screens)
6. [Home / Dashboard](#6-home--dashboard)
7. [Trip Planner Flow](#7-trip-planner-flow)
8. [Trip Detail View](#8-trip-detail-view)
9. [Explore & Discover](#9-explore--discover)
10. [Profile & Settings](#10-profile--settings)
11. [Offline Support](#11-offline-support)
12. [Push Notifications](#12-push-notifications)
13. [Maps Integration](#13-maps-integration)
14. [Platform-Specific Considerations](#14-platform-specific-considerations)
15. [State Management](#15-state-management)
16. [Performance](#16-performance)

---

## 1. Overview

The TripCraft mobile app provides the same core experience as the web dashboard — plan trips with AI, save itineraries, browse community trips — optimized for on-the-go usage. It shares TypeScript types, API client logic, and Zustand stores with the web frontend.

### Mobile-Specific Advantages

| Feature | Why Mobile |
|---------|-----------|
| Offline itineraries | View saved trips without internet while traveling |
| GPS-aware suggestions | "You're near Senso-ji — it's on today's schedule!" |
| Push notifications | Trip reminders, weather alerts for upcoming trips |
| Camera integration | Save trip photos linked to itinerary places |
| Native maps | Smoother pan/zoom, turn-by-turn navigation handoff |

---

## 2. Technology Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| Framework | Expo SDK 52+ | Managed workflow, OTA updates, simplified native modules |
| Language | TypeScript | Shared types with web frontend |
| Navigation | React Navigation v7 | Native stack navigator, tab navigator, deep linking |
| Maps | react-native-maps | Native MapView (Apple Maps on iOS, Google Maps on Android) |
| State | Zustand | Same stores as web, no provider wrappers needed |
| Server state | TanStack Query | Same caching/revalidation pattern as web (SWR alternative) |
| Storage | expo-secure-store | Encrypted token storage (replaces httpOnly cookies) |
| Offline | expo-sqlite + MMKV | Local trip cache + fast key-value store |
| Notifications | expo-notifications | Push notification handling |
| Styling | NativeWind (Tailwind for RN) | Share Tailwind class conventions with web |

---

## 3. Code Sharing Strategy

### Shared Packages (monorepo)

```
travel-planner/
├── packages/
│   └── shared/                  # Shared between web and mobile
│       ├── types/
│       │   └── index.ts         # TravelPlan, PlaceItem, DaySchedule, User, etc.
│       ├── api/
│       │   ├── client.ts        # Base API client (fetch wrapper with auth)
│       │   ├── trips.ts         # Trip CRUD operations
│       │   ├── auth.ts          # Login, signup, refresh token
│       │   └── streaming.ts     # SSE parser (platform-agnostic)
│       ├── stores/
│       │   ├── authStore.ts     # Auth state (token storage injected)
│       │   ├── tripStore.ts     # Current planning state
│       │   └── uiStore.ts       # Theme, preferences
│       └── utils/
│           ├── format.ts        # Date formatting, price level → $$$
│           └── validation.ts    # Form validation rules
│
├── frontend/                    # Web app (React + Vite)
│   └── src/
│       ├── ...
│       └── imports from @tripcraft/shared
│
└── mobile/                      # Mobile app (Expo)
    └── src/
        ├── ...
        └── imports from @tripcraft/shared
```

### What Is NOT Shared

| Layer | Reason |
|-------|--------|
| Components/UI | React DOM vs React Native primitives are fundamentally different |
| Navigation | React Router (web) vs React Navigation (mobile) |
| Maps | Google Maps JS SDK (web) vs react-native-maps (mobile) |
| Token storage | httpOnly cookie (web) vs expo-secure-store (mobile) |
| File/camera access | Web File API vs expo-image-picker |

### Dependency Injection for Platform Differences

```typescript
// packages/shared/api/client.ts
interface TokenStorage {
  getToken(): Promise<string | null>
  setToken(token: string): Promise<void>
  clearToken(): Promise<void>
}

// The API client accepts a storage implementation
export function createApiClient(storage: TokenStorage) {
  return {
    async fetch<T>(path: string, options?: RequestInit): Promise<T> {
      const token = await storage.getToken()
      // ... rest of fetch logic
    }
  }
}

// Web: uses in-memory Zustand store
// Mobile: uses expo-secure-store
```

---

## 4. Navigation Structure

### Navigator Hierarchy

```
RootNavigator (Stack)
├── AuthStack (Stack) — shown when not authenticated
│   ├── Welcome           → App intro / hero
│   ├── Login             → Email + OAuth
│   └── Signup            → Registration form
│
├── MainTabs (Bottom Tab) — shown when authenticated
│   ├── HomeTab (Stack)
│   │   ├── Dashboard     → Trip list + recommendations
│   │   └── TripDetail    → Full itinerary view
│   │
│   ├── PlanTab (Stack)
│   │   ├── PlanForm      → Trip planning input
│   │   ├── PlanProgress  → SSE streaming progress
│   │   └── PlanResult    → Generated itinerary (save prompt)
│   │
│   ├── ExploreTab (Stack)
│   │   ├── Explore       → Browse community trips
│   │   └── SharedTrip    → Public trip detail
│   │
│   └── ProfileTab (Stack)
│       ├── Profile       → User stats + public trips
│       └── Settings      → Account, preferences, privacy
│
└── Modals (presented over any screen)
    ├── ShareModal        → Generate + copy share link
    ├── PlaceDetailModal  → Expanded place card with photos
    └── MapFullScreen     → Full-screen map with all markers
```

### Bottom Tab Bar

```
┌──────────────────────────────────────────┐
│                                          │
│   🏠 Home    🗺 Plan    🔍 Explore    👤 Me │
│                                          │
└──────────────────────────────────────────┘
```

### Deep Linking

```typescript
// app.json (Expo)
{
  "expo": {
    "scheme": "tripcraft",
    "web": { "bundler": "metro" }
  }
}

// Linking config
const linking = {
  prefixes: ['tripcraft://', 'https://tripcraft.app'],
  config: {
    screens: {
      MainTabs: {
        screens: {
          HomeTab: {
            screens: {
              TripDetail: 'trip/:tripId',
            }
          }
        }
      },
      SharedTrip: 'shared/:shareId',
    }
  }
}
```

Links like `tripcraft://trip/abc123` or `https://tripcraft.app/shared/xyz` open the correct screen.

---

## 5. Authentication Screens

### Welcome Screen

```
┌─────────────────────────────┐
│                             │
│         ✈ TripCraft         │
│                             │
│    AI-powered travel        │
│    planning that learns     │
│    your style               │
│                             │
│   ┌───────────────────────┐ │
│   │   Get Started         │ │
│   └───────────────────────┘ │
│   ┌───────────────────────┐ │
│   │   I have an account   │ │
│   └───────────────────────┘ │
│                             │
└─────────────────────────────┘
```

### Login Screen

```
┌─────────────────────────────┐
│  ← Back                     │
│                             │
│  Welcome back               │
│                             │
│  ┌───────────────────────┐  │
│  │ 🔵 Continue with Google│  │
│  └───────────────────────┘  │
│  ┌───────────────────────┐  │
│  │ 🍎 Continue with Apple │  │
│  └───────────────────────┘  │
│                             │
│  ─────── or ───────         │
│                             │
│  Email                      │
│  ┌───────────────────────┐  │
│  │                       │  │
│  └───────────────────────┘  │
│  Password                   │
│  ┌───────────────────────┐  │
│  │                   👁   │  │
│  └───────────────────────┘  │
│                             │
│  ┌───────────────────────┐  │
│  │      Sign In          │  │
│  └───────────────────────┘  │
│                             │
│  Forgot password?           │
│                             │
└─────────────────────────────┘
```

### Mobile OAuth Flow

```
1. User taps "Continue with Google"
2. Expo AuthSession opens in-app browser (WebBrowser.openAuthSessionAsync)
3. Google consent screen displayed
4. Redirect back to app: tripcraft://auth/callback?code=...
5. App sends code to POST /api/auth/google/callback
6. Backend returns JWT access + refresh tokens
7. Tokens stored in expo-secure-store
8. Navigator switches from AuthStack → MainTabs
```

### Token Storage (Mobile-Specific)

```typescript
// mobile/src/utils/tokenStorage.ts
import * as SecureStore from 'expo-secure-store'

export const mobileTokenStorage: TokenStorage = {
  async getToken() {
    return SecureStore.getItemAsync('access_token')
  },
  async setToken(token: string) {
    await SecureStore.setItemAsync('access_token', token)
  },
  async clearToken() {
    await SecureStore.deleteItemAsync('access_token')
    await SecureStore.deleteItemAsync('refresh_token')
  },
}
```

---

## 6. Home / Dashboard

### Screen Layout

```
┌─────────────────────────────┐
│  TripCraft        🔔  ⚙    │
├─────────────────────────────┤
│                             │
│  Welcome back, Arthur       │
│                             │
│  ┌─ AI Picks for You ─────┐│
│  │ ← [Kyoto] [Florence]  →││
│  │   "Similar to your      ││
│  │    Tokyo trip"           ││
│  └─────────────────────────┘│
│                             │
│  My Trips                   │
│  ┌─────────────────────────┐│
│  │ 📍 Tokyo, Japan         ││
│  │    3 days · Jan 15–17   ││
│  │    ★★★★★               ││
│  ├─────────────────────────┤│
│  │ 📍 Paris, France        ││
│  │    4 days · Dec 10–13   ││
│  │    ★★★★☆               ││
│  ├─────────────────────────┤│
│  │ 📍 London, UK           ││
│  │    3 days · Nov 5–7     ││
│  │    ★★★★★               ││
│  └─────────────────────────┘│
│                             │
│  [+ Plan New Trip]          │
│                             │
└─────────────────────────────┘
│ 🏠 Home  🗺 Plan  🔍 Explore  👤 │
└─────────────────────────────┘
```

### AI Recommendations Carousel

Horizontal `FlatList` with snap-to-item behavior. Each card shows:
- Destination name + hero image
- One-line personalization reason from RAG
- "Plan this trip →" CTA

```typescript
<FlatList
  horizontal
  pagingEnabled
  showsHorizontalScrollIndicator={false}
  data={recommendations}
  renderItem={({ item }) => <RecommendationCard {...item} />}
/>
```

### Trip List

Vertical `FlatList` with pull-to-refresh. Each row is tappable → navigates to `TripDetail`.

Long-press → action sheet: Share, Duplicate, Delete.

```typescript
<FlatList
  data={trips}
  refreshing={isRefreshing}
  onRefresh={refetch}
  renderItem={({ item }) => (
    <TripRow
      trip={item}
      onPress={() => navigation.navigate('TripDetail', { tripId: item.id })}
      onLongPress={() => showActionSheet(item)}
    />
  )}
/>
```

---

## 7. Trip Planner Flow

### Step 1: Plan Form

```
┌─────────────────────────────┐
│  ← Back                     │
│                             │
│  Where to?                  │
│  ┌───────────────────────┐  │
│  │ 🔍 Search city...     │  │
│  └───────────────────────┘  │
│  [Tokyo] [Paris] [Bali]     │
│  Quick picks ↑              │
│                             │
│  How many days?             │
│  [2] [3] [4] [5]           │
│                             │
│  Budget                     │
│  [$] [$$] [$$$] [$$$$]     │
│                             │
│  When? (optional)           │
│  ┌──────────┐ ┌──────────┐ │
│  │ Start    │ │ End      │ │
│  └──────────┘ └──────────┘ │
│                             │
│  What do you enjoy?         │
│  [🍜Local food] [🏛History] │
│  [🌿Nature] [🛍Shopping]   │
│  [🎨Museums] [🌃Nightlife] │
│                             │
│  ┌─ Your Style ───────────┐│
│  │ Based on past trips:    ││
│  │ "You love ramen & temples││
│  │  We'll find the best!"  ││
│  └─────────────────────────┘│
│                             │
│  ┌───────────────────────┐  │
│  │   Plan My Trip ✈      │  │
│  └───────────────────────┘  │
└─────────────────────────────┘
```

**City autocomplete:** As user types, debounced API call to `GET /api/search/places?query=<input>&type=city`. Results shown in a dropdown overlay.

**Quick picks:** Recent cities or trending destinations. Tapping fills the city field.

**Preference tags:** Multi-select toggle buttons. Selected tags get a filled background.

### Step 2: Planning Progress

```
┌─────────────────────────────┐
│                             │
│         ✈                   │
│    Planning your trip...    │
│                             │
│  ✅ Checking weather        │
│     Sunny, 22°C            │
│                             │
│  ✅ Finding restaurants     │
│     Found 12 spots         │
│                             │
│  ⏳ Crafting itinerary...   │
│     ● ● ●                  │
│                             │
│  ┌─ Did you know? ────────┐│
│  │ Tokyo has over 160,000  ││
│  │ restaurants — more than ││
│  │ any city in the world!  ││
│  └─────────────────────────┘│
│                             │
│  [Cancel]                   │
│                             │
└─────────────────────────────┘
```

Same SSE streaming as web. Progress steps animate in sequence. A "fun fact" card rotates during the wait (hardcoded or fetched from a facts endpoint).

**Cancel:** Aborts the fetch stream, navigates back to form with fields preserved.

### Step 3: Plan Result

```
┌─────────────────────────────┐
│  Tokyo, Japan — 3 Days   ✈ │
├─────────────────────────────┤
│                             │
│  ┌─────────────────────────┐│
│  │      [Map Preview]      ││
│  │   tap to expand ↗       ││
│  └─────────────────────────┘│
│                             │
│  [Day 1] [Day 2] [Day 3]   │
│                             │
│  ☀ Morning                  │
│  ┌─────────────────────────┐│
│  │ 📸 Senso-ji Temple      ││
│  │ Asakusa · ★4.8 · Free  ││
│  │ "Ancient Buddhist temple ││
│  │  with stunning gate"    ││
│  └─────────────────────────┘│
│  ┌─────────────────────────┐│
│  │ 📸 Nakamise Street      ││
│  │ Asakusa · ★4.6 · $     ││
│  └─────────────────────────┘│
│                             │
│  🍜 Lunch                   │
│  ┌─────────────────────────┐│
│  │ 📸 Ichiran Ramen        ││
│  │ Asakusa · ★4.7 · $$    ││
│  └─────────────────────────┘│
│                             │
│  ... afternoon + dinner     │
│                             │
│  ┌───────────────────────┐  │
│  │   Save This Trip 💾   │  │
│  └───────────────────────┘  │
│  ┌───────────────────────┐  │
│  │   Regenerate 🔄       │  │
│  └───────────────────────┘  │
│                             │
└─────────────────────────────┘
```

**Save:** `POST /api/trips` → saves to database → navigates to `TripDetail` (owner view).

**Regenerate:** Re-runs the full SSE flow. Previous result is discarded.

**Map preview:** Compact map showing all day markers. Tap → `MapFullScreen` modal with day filtering, route lines, full interaction.

---

## 8. Trip Detail View

Accessed from Dashboard → TripRow tap, or after saving a new trip.

### Screen Layout

```
┌─────────────────────────────┐
│  ← Back    Tokyo    ⋯ More  │
├─────────────────────────────┤
│                             │
│  ┌─────────────────────────┐│
│  │      [Map View]         ││
│  │  1•──2•──3•  4•──5•    ││
│  │     tap to expand ↗     ││
│  └─────────────────────────┘│
│                             │
│  3 Days · Jan 15–17, 2026   │
│  Budget: $$ · Style: Foodie │
│                             │
│  [Day 1] [Day 2] [Day 3]   │
│  ─────────────────────────  │
│                             │
│  ☀ Morning                  │
│  ┌─────────────────────────┐│
│  │ Senso-ji Temple         ││
│  │ ★4.8 · Asakusa         ││
│  │ 📍 Navigate  📸 Photos  ││
│  └─────────────────────────┘│
│                             │
│  ... rest of day            │
│                             │
│  ┌─ Tips ─────────────────┐│
│  │ • Buy a Suica card...   ││
│  │ • Best ramen is in...   ││
│  └─────────────────────────┘│
│                             │
└─────────────────────────────┘
```

### "More" Action Sheet (⋯)

```
┌───────────────────────────┐
│  Share Trip               │
│  Edit Trip                │
│  Regenerate Day           │
│  Download Offline         │
│  Delete Trip              │
│  Cancel                   │
└───────────────────────────┘
```

### Place Card Actions (Mobile-Specific)

- **Navigate:** Opens Apple Maps / Google Maps with directions to place coordinates
- **Photos:** Opens place photos gallery (from Google Places photo API)
- **Call:** If phone number available, initiates call
- **Save:** Bookmark a specific place to a "Favorites" list

```typescript
// Navigate to a place using native maps
import { Linking, Platform } from 'react-native'

function openNavigation(lat: number, lng: number, name: string) {
  const url = Platform.select({
    ios: `maps:?daddr=${lat},${lng}&q=${encodeURIComponent(name)}`,
    android: `google.navigation:q=${lat},${lng}`,
  })
  if (url) Linking.openURL(url)
}
```

### Swipe Between Days

In addition to day tabs, support horizontal swipe gesture to switch days:

```typescript
<PagerView
  initialPage={0}
  onPageSelected={(e) => setSelectedDay(e.nativeEvent.position + 1)}
>
  {plan.itinerary.map((day) => (
    <DayItinerary key={day.day} day={day} />
  ))}
</PagerView>
```

---

## 9. Explore & Discover

### Screen Layout

```
┌─────────────────────────────┐
│  Explore                    │
├─────────────────────────────┤
│                             │
│  ┌───────────────────────┐  │
│  │ 🔍 Search trips...    │  │
│  └───────────────────────┘  │
│                             │
│  Trending                   │
│  ← [Tokyo] [Paris] [Bali] →│
│                             │
│  Popular Trips              │
│  ┌─────────────────────────┐│
│  │ 📸 Tokyo by @jen        ││
│  │ 3 days · ★4.8 · 124👁  ││
│  ├─────────────────────────┤│
│  │ 📸 Rome by @max         ││
│  │ 4 days · ★4.9 · 89👁   ││
│  ├─────────────────────────┤│
│  │ 📸 Bali by @sam         ││
│  │ 5 days · ★4.7 · 201👁  ││
│  └─────────────────────────┘│
│                             │
│  Categories                 │
│  [🏖Beach] [🏛History]      │
│  [🍜Foodie] [🏔Adventure]  │
│                             │
└─────────────────────────────┘
│ 🏠 Home  🗺 Plan  🔍 Explore  👤 │
└─────────────────────────────┘
```

Tapping a trip → `SharedTrip` screen (read-only). "Plan similar" button → pre-fills PlanForm.

---

## 10. Profile & Settings

### Profile Screen

```
┌─────────────────────────────┐
│  Profile               ⚙   │
├─────────────────────────────┤
│                             │
│        ┌─────┐              │
│        │ 🧑  │              │
│        └─────┘              │
│      Arthur G.              │
│  12 trips · 4 countries     │
│                             │
│  ┌────────┐ ┌────────┐     │
│  │12 Trips│ │36 Days │     │
│  └────────┘ └────────┘     │
│                             │
│  Favorite Styles            │
│  [🍜Ramen] [🏛Temples]      │
│  [🎨Museums]                │
│                             │
│  Public Trips               │
│  ┌─────────────────────────┐│
│  │ Tokyo · 3 days · ★4.8  ││
│  ├─────────────────────────┤│
│  │ Paris · 4 days · ★4.9  ││
│  └─────────────────────────┘│
│                             │
└─────────────────────────────┘
```

### Settings Screen

```
┌─────────────────────────────┐
│  ← Settings                 │
├─────────────────────────────┤
│                             │
│  Account                    │
│  ┌─────────────────────────┐│
│  │ Name          Arthur G. ││
│  │ Email     a@example.com ││
│  │ Password      ••••••   >││
│  └─────────────────────────┘│
│                             │
│  Defaults                   │
│  ┌─────────────────────────┐│
│  │ Trip days           3   ││
│  │ Budget             $$   ││
│  │ Preferences      Edit  >││
│  └─────────────────────────┘│
│                             │
│  Privacy                    │
│  ┌─────────────────────────┐│
│  │ Trips public    [🔘 On] ││
│  │ Show profile    [🔘 On] ││
│  └─────────────────────────┘│
│                             │
│  Connected Accounts         │
│  ┌─────────────────────────┐│
│  │ Google     Connected ✓  ││
│  │ Apple      Connect     >││
│  └─────────────────────────┘│
│                             │
│  [Export My Data]           │
│  [Log Out]                  │
│  [Delete Account]           │
│                             │
└─────────────────────────────┘
```

---

## 11. Offline Support

### Strategy

Trips are cached locally so users can view saved itineraries without internet (critical for travelers abroad).

### Architecture

```
┌──────────────────────────────────────────────┐
│  TanStack Query Cache (in-memory)            │
│  ↕ sync                                     │
│  expo-sqlite (persistent local DB)           │
│  ├── trips table (full TravelPlan JSON)      │
│  ├── places table (place details + photos)   │
│  └── sync_queue (pending writes)             │
└──────────────────────────────────────────────┘
```

### Offline Trip Viewing

```typescript
// On trip fetch success, cache locally
queryClient.setQueryDefaults(['trip'], {
  cacheTime: Infinity,           // never evict from memory
  staleTime: 5 * 60 * 1000,     // 5 min before background refetch
})

// Custom persister saves query cache to expo-sqlite
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { MMKV } from 'react-native-mmkv'

const storage = new MMKV()
const persister = createSyncStoragePersister({
  storage: {
    getItem: (key) => storage.getString(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
})
```

### Offline Indicators

```typescript
import NetInfo from '@react-native-community/netinfo'

function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(true)
  useEffect(() => {
    return NetInfo.addEventListener(state => {
      setIsOnline(state.isConnected ?? false)
    })
  }, [])
  return isOnline
}
```

When offline:
- Banner at top: "You're offline — viewing cached data"
- "Plan New Trip" button disabled
- Saved trips remain fully browsable
- Edits queued in `sync_queue`, synced when back online

---

## 12. Push Notifications

### Notification Types

| Type | Trigger | Content |
|------|---------|---------|
| Trip reminder | Day before trip start date | "Your Tokyo trip starts tomorrow! Check your Day 1 plan" |
| Weather alert | Weather changes for upcoming trip | "Rain expected in Paris on Day 2 — pack an umbrella!" |
| Recommendation | Weekly (if enabled) | "Based on your trips, you'd love Kyoto 🗾" |
| Share notification | Someone views your shared trip | "@jen viewed your Tokyo itinerary" |

### Implementation

```typescript
// mobile/src/utils/notifications.ts
import * as Notifications from 'expo-notifications'

// Register push token on login
async function registerForPush() {
  const { status } = await Notifications.requestPermissionsAsync()
  if (status !== 'granted') return

  const token = (await Notifications.getExpoPushTokenAsync()).data
  // Send token to backend: POST /api/users/me/push-token
  await api.fetch('/api/users/me/push-token', {
    method: 'POST',
    body: JSON.stringify({ token, platform: Platform.OS }),
  })
}

// Handle notification tap
Notifications.addNotificationResponseReceivedListener((response) => {
  const { tripId } = response.notification.request.content.data
  if (tripId) navigation.navigate('TripDetail', { tripId })
})
```

### Backend Push Service

Backend stores Expo push tokens per user. A scheduled job (cron or task queue) checks for upcoming trips and sends reminders via Expo Push API.

---

## 13. Maps Integration

### react-native-maps Setup

```typescript
// mobile/src/components/MapView.tsx
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps'

function TripMap({ day, allDays, onMarkerPress }: TripMapProps) {
  const mapRef = useRef<MapView>(null)

  // Fit to markers when day changes
  useEffect(() => {
    const places = getAllPlacesForDay(day)
    if (places.length > 0 && mapRef.current) {
      mapRef.current.fitToCoordinates(
        places.map(p => ({ latitude: p.lat, longitude: p.lng })),
        { edgePadding: { top: 60, right: 60, bottom: 60, left: 60 } }
      )
    }
  }, [day])

  return (
    <MapView
      ref={mapRef}
      provider={PROVIDER_GOOGLE}  // Use Google Maps on Android
      style={{ flex: 1 }}
      showsUserLocation
    >
      {places.map((place, i) => (
        <Marker
          key={place.place_id}
          coordinate={{ latitude: place.lat, longitude: place.lng }}
          title={place.name}
          description={place.description}
          pinColor={place.category === 'restaurant' ? '#f97316' : '#3b82f6'}
          onPress={() => onMarkerPress(place)}
        />
      ))}

      {routeCoordinates && (
        <Polyline
          coordinates={routeCoordinates}
          strokeColor="#3b82f6"
          strokeWidth={3}
        />
      )}
    </MapView>
  )
}
```

### Full-Screen Map Modal

Tapping the compact map preview opens a full-screen modal with:
- Day filter tabs at top
- All markers with numbered labels
- Route polylines between stops
- Current user location (GPS dot)
- "Navigate to nearest" button

### Handoff to Native Navigation

```typescript
// Long-press a marker → "Get Directions"
// Opens Apple Maps (iOS) or Google Maps (Android) with turn-by-turn
function openDirections(place: PlaceItem) {
  const url = Platform.select({
    ios: `maps:?daddr=${place.lat},${place.lng}`,
    android: `google.navigation:q=${place.lat},${place.lng}`,
  })
  Linking.openURL(url!)
}
```

---

## 14. Platform-Specific Considerations

### iOS

| Feature | Implementation |
|---------|---------------|
| Sign in with Apple | Required by App Store if any social login is offered |
| Safe area | `SafeAreaView` wrapper on all screens |
| Haptic feedback | `expo-haptics` on button press, day swipe |
| Apple Maps default | Use Apple Maps provider on iOS for consistency |
| App Tracking Transparency | Prompt before analytics if using IDFA |

### Android

| Feature | Implementation |
|---------|---------------|
| Material You theming | Follow system dynamic colors where possible |
| Back gesture | React Navigation handles natively |
| Google Maps provider | `PROVIDER_GOOGLE` in react-native-maps |
| Notification channels | Create channels for each notification type |
| Edge-to-edge display | Configure `expo-navigation-bar` |

### Shared

| Feature | Implementation |
|---------|---------------|
| Dark mode | NativeWind dark: classes, follow system preference |
| Accessibility | All images have `accessibilityLabel`, touch targets ≥ 44pt |
| Locale | Date formatting via `Intl.DateTimeFormat` |
| Keyboard avoidance | `KeyboardAvoidingView` on all form screens |

---

## 15. State Management

### Store Architecture (Same as Web)

```typescript
// Shared stores (from packages/shared)
import { useAuthStore } from '@tripcraft/shared/stores/authStore'
import { useTripStore } from '@tripcraft/shared/stores/tripStore'

// Mobile-only stores
// mobile/src/stores/offlineStore.ts — sync queue, cached trip IDs
// mobile/src/stores/locationStore.ts — GPS position, nearby places
```

### Data Flow

```
User taps "Plan" → useTripStore.startPlanning()
                 → SSE stream begins (shared streaming.ts)
                 → useTripStore.setStep() per event
                 → PlanProgress screen re-renders
                 → useTripStore.setPlan() on done
                 → PlanResult screen renders
                 → User taps "Save" → POST /api/trips
                 → TanStack Query cache invalidated
                 → Navigate to TripDetail
```

---

## 16. Performance

### List Rendering

All long lists use `FlatList` with:
- `getItemLayout` for fixed-height rows (skip measurement)
- `removeClippedSubviews` on Android
- `windowSize={5}` to limit offscreen rendering

### Image Caching

```typescript
// Use expo-image for automatic disk caching
import { Image } from 'expo-image'

<Image
  source={{ uri: place.photo_url }}
  placeholder={blurhash}    // low-res placeholder
  contentFit="cover"
  transition={200}
/>
```

### Bundle Size

- Expo EAS build with tree-shaking
- Hermes JS engine (default in Expo SDK 52+) for faster startup
- Lazy-load screens via React Navigation's `lazy: true` (default)

### Memory Management

- Clear map markers when screen unfocuses (`useIsFocused()`)
- Release large image caches on memory warning
- Limit offline cache to 50 most recent trips

### Startup Time

```
Cold start target: < 2 seconds

1. Hermes pre-compiled bytecode          ~300ms
2. React Navigation render               ~200ms
3. Auth token check (SecureStore)         ~100ms
4. Home screen render (cached data)       ~200ms
5. Background: fetch fresh data           async
```
