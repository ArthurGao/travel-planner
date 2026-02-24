export interface PlaceItem {
  name: string
  address: string
  lat: number
  lng: number
  rating?: number
  price_level?: number
  place_id?: string
  photo_url?: string
  types?: string[]
  description?: string
}

export interface DaySchedule {
  day: number
  date_label: string
  morning: PlaceItem[]
  lunch?: PlaceItem
  afternoon: PlaceItem[]
  dinner?: PlaceItem
  notes: string
}

export interface TravelPlan {
  city: string
  country: string
  days: number
  itinerary: DaySchedule[]
  summary: string
  tips: string[]
  map_center?: { lat: number; lng: number }
}

export interface TravelRequest {
  city: string
  country: string
  days: number
  preferences?: {
    food_style?: string
    attraction_style?: string
    budget?: 'budget' | 'mid-range' | 'luxury'
  }
}

export type PlanStep = 'idle' | 'weather' | 'places' | 'planning' | 'done' | 'error'
