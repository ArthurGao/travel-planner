import { useEffect } from 'react'
import { AlertCircle } from 'lucide-react'
import { useGoogleMap } from '../hooks/useGoogleMap'
import { DaySchedule } from '../types'

interface Props {
  day: DaySchedule | null
  mapCenter?: { lat: number; lng: number }
}

export function MapView({ day, mapCenter }: Props) {
  const { loaded, error, clearMarkers, addMarkers, centerMap, fitMarkers } =
    useGoogleMap('travel-map')

  useEffect(() => {
    if (!loaded || !day) return

    clearMarkers()

    const attractions = [...day.morning, ...day.afternoon]
    const restaurants = [day.lunch, day.dinner].filter(Boolean) as typeof day.morning

    addMarkers(attractions, 'attraction')
    addMarkers(restaurants, 'restaurant')
    fitMarkers()
  }, [loaded, day])

  useEffect(() => {
    if (loaded && mapCenter) {
      centerMap(mapCenter.lat, mapCenter.lng, 13)
    }
  }, [loaded, mapCenter])

  return (
    <div className="relative w-full h-full min-h-[300px] rounded-2xl overflow-hidden border border-gray-200">
      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-50 z-10 p-6 text-center">
          <AlertCircle size={32} className="text-amber-500 mb-3" />
          <p className="text-sm text-gray-600 font-medium">Map unavailable</p>
          <p className="text-xs text-gray-400 mt-1">{error}</p>
        </div>
      )}

      {!loaded && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-50">
          <span className="animate-spin border-2 border-blue-500 border-t-transparent rounded-full w-6 h-6" />
        </div>
      )}

      <div id="travel-map" className="w-full h-full" style={{ minHeight: '300px' }} />

      {/* Legend */}
      {loaded && !error && (
        <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm rounded-xl px-3 py-2 text-xs flex gap-3 shadow-sm">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
            Attraction
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-orange-500 inline-block" />
            Food
          </span>
        </div>
      )}
    </div>
  )
}
