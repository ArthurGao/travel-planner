import { useState } from 'react'
import { MapPin, Calendar, Utensils, Landmark, DollarSign, Sparkles } from 'lucide-react'
import { TravelRequest } from '../types'

interface Props {
  onSubmit: (req: TravelRequest) => void
  loading: boolean
}

export function SearchForm({ onSubmit, loading }: Props) {
  const [city, setCity] = useState('')
  const [country, setCountry] = useState('')
  const [days, setDays] = useState(3)
  const [foodStyle, setFoodStyle] = useState('')
  const [attractionStyle, setAttractionStyle] = useState('')
  const [budget, setBudget] = useState<'budget' | 'mid-range' | 'luxury'>('mid-range')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!city.trim() || !country.trim()) return
    onSubmit({
      city: city.trim(),
      country: country.trim(),
      days,
      preferences: {
        food_style: foodStyle || undefined,
        attraction_style: attractionStyle || undefined,
        budget,
      },
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* City + Country */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
          <div className="relative">
            <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Tokyo"
              required
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Country</label>
          <input
            type="text"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder="e.g. Japan"
            required
            className="w-full px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          />
        </div>
      </div>

      {/* Days */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <Calendar size={14} className="inline mr-1" />
          Number of days
        </label>
        <div className="flex gap-2">
          {[2, 3, 4, 5].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`flex-1 py-2 rounded-xl text-sm font-medium border transition-all ${
                days === d
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'
              }`}
            >
              {d} days
            </button>
          ))}
        </div>
      </div>

      {/* Food preference */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <Utensils size={14} className="inline mr-1" />
          Food style (optional)
        </label>
        <input
          type="text"
          value={foodStyle}
          onChange={(e) => setFoodStyle(e.target.value)}
          placeholder="e.g. local street food, sushi, vegetarian"
          className="w-full px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
        />
      </div>

      {/* Attraction preference */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <Landmark size={14} className="inline mr-1" />
          Attraction style (optional)
        </label>
        <input
          type="text"
          value={attractionStyle}
          onChange={(e) => setAttractionStyle(e.target.value)}
          placeholder="e.g. museums, nature, hidden gems"
          className="w-full px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
        />
      </div>

      {/* Budget */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          <DollarSign size={14} className="inline mr-1" />
          Budget
        </label>
        <div className="flex gap-2">
          {(['budget', 'mid-range', 'luxury'] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBudget(b)}
              className={`flex-1 py-2 rounded-xl text-sm font-medium border capitalize transition-all ${
                budget === b
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'
              }`}
            >
              {b}
            </button>
          ))}
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || !city || !country}
        className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
      >
        {loading ? (
          <span className="animate-spin border-2 border-white border-t-transparent rounded-full w-4 h-4" />
        ) : (
          <Sparkles size={16} />
        )}
        {loading ? 'Planning your trip...' : 'Generate My Trip'}
      </button>
    </form>
  )
}
