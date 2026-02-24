import { Sun, Sunset, Coffee, UtensilsCrossed, Info } from 'lucide-react'
import { DaySchedule } from '../types'
import { PlaceCard } from './PlaceCard'

interface Props {
  day: DaySchedule
  onPlaceClick: (lat: number, lng: number, name: string) => void
}

export function DayItinerary({ day, onPlaceClick }: Props) {
  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-bold text-lg text-gray-800">{day.date_label}</h3>
      </div>

      {/* Morning */}
      {day.morning.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Sun size={16} className="text-amber-500" />
            <span className="text-sm font-semibold text-gray-600">Morning</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {day.morning.map((p, i) => (
              <PlaceCard
                key={p.place_id || i}
                place={p}
                badge="Attraction"
                badgeColor="blue"
                onClick={() => onPlaceClick(p.lat, p.lng, p.name)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Lunch */}
      {day.lunch && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Coffee size={16} className="text-orange-400" />
            <span className="text-sm font-semibold text-gray-600">Lunch</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <PlaceCard
              place={day.lunch}
              badge="Lunch"
              badgeColor="orange"
              onClick={() => onPlaceClick(day.lunch!.lat, day.lunch!.lng, day.lunch!.name)}
            />
          </div>
        </section>
      )}

      {/* Afternoon */}
      {day.afternoon.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Sunset size={16} className="text-yellow-500" />
            <span className="text-sm font-semibold text-gray-600">Afternoon</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {day.afternoon.map((p, i) => (
              <PlaceCard
                key={p.place_id || i}
                place={p}
                badge="Attraction"
                badgeColor="blue"
                onClick={() => onPlaceClick(p.lat, p.lng, p.name)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Dinner */}
      {day.dinner && (
        <section>
          <div className="flex items-center gap-2 mb-3">
            <UtensilsCrossed size={16} className="text-red-400" />
            <span className="text-sm font-semibold text-gray-600">Dinner</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <PlaceCard
              place={day.dinner}
              badge="Dinner"
              badgeColor="red"
              onClick={() => onPlaceClick(day.dinner!.lat, day.dinner!.lng, day.dinner!.name)}
            />
          </div>
        </section>
      )}

      {/* Day notes */}
      {day.notes && (
        <div className="flex gap-2 p-3 bg-blue-50 rounded-xl">
          <Info size={15} className="text-blue-500 shrink-0 mt-0.5" />
          <p className="text-sm text-blue-700">{day.notes}</p>
        </div>
      )}
    </div>
  )
}
