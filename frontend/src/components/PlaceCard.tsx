import { MapPin, Star, DollarSign } from 'lucide-react'
import { PlaceItem } from '../types'

interface Props {
  place: PlaceItem
  badge?: string
  badgeColor?: string
  onClick?: () => void
}

export function PlaceCard({ place, badge, badgeColor = 'blue', onClick }: Props) {
  const priceStr = place.price_level ? '$'.repeat(place.price_level) : null

  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden transition-all hover:shadow-md ${
        onClick ? 'cursor-pointer hover:-translate-y-0.5' : ''
      }`}
    >
      {/* Photo or gradient placeholder */}
      <div className={`h-24 ${place.photo_url ? '' : 'bg-gradient-to-br from-blue-400 to-indigo-500'} relative`}>
        {place.photo_url && (
          <img src={place.photo_url} alt={place.name} className="w-full h-full object-cover" />
        )}
        {badge && (
          <span
            className={`absolute top-2 left-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-${badgeColor}-600 text-white`}
          >
            {badge}
          </span>
        )}
      </div>

      <div className="p-3">
        <h4 className="font-semibold text-gray-800 text-sm leading-tight">{place.name}</h4>

        <div className="flex items-center gap-1 mt-1">
          <MapPin size={11} className="text-gray-400 shrink-0" />
          <span className="text-xs text-gray-400 truncate">{place.address}</span>
        </div>

        <div className="flex items-center gap-3 mt-2">
          {place.rating && (
            <span className="flex items-center gap-0.5 text-xs font-medium text-amber-600">
              <Star size={11} fill="currentColor" />
              {place.rating}
            </span>
          )}
          {priceStr && (
            <span className="flex items-center gap-0.5 text-xs text-gray-500">
              <DollarSign size={11} />
              {priceStr}
            </span>
          )}
        </div>

        {place.description && (
          <p className="text-xs text-gray-500 mt-1.5 line-clamp-2">{place.description}</p>
        )}
      </div>
    </div>
  )
}
