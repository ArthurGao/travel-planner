import { useState } from 'react'
import { Plane, RotateCcw } from 'lucide-react'
import { SearchForm } from '../components/SearchForm'
import { PlanningProgress } from '../components/PlanningProgress'
import { DayItinerary } from '../components/DayItinerary'
import { MapView } from '../components/MapView'
import { TipsPanel } from '../components/TipsPanel'
import { useTravelStore } from '../store/travelStore'
import { generatePlanStream } from '../utils/api'
import { TravelRequest } from '../types'

export function HomePage() {
  const { plan, step, stepMessage, error, selectedDay, setPlan, setStep, setError, setSelectedDay, reset } =
    useTravelStore()
  const [mapFocus, setMapFocus] = useState<{ lat: number; lng: number } | null>(null)

  const loading = ['weather', 'places', 'planning'].includes(step)

  const handleSubmit = async (req: TravelRequest) => {
    reset()
    setStep('weather', 'Checking weather conditions...')

    await generatePlanStream(
      req,
      (s, msg) => setStep(s, msg),
      (p) => setPlan(p),
      (msg) => setError(msg),
    )
  }

  const handlePlaceClick = (lat: number, lng: number) => {
    setMapFocus({ lat, lng })
  }

  const currentDay = plan?.itinerary.find((d) => d.day === selectedDay) || null

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-100 px-6 py-4 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
          <Plane size={16} className="text-white" />
        </div>
        <h1 className="text-lg font-bold text-gray-800">TripCraft</h1>
        <span className="text-xs text-gray-400 ml-1">AI Travel Planner</span>
        {plan && (
          <button
            onClick={reset}
            className="ml-auto flex items-center gap-1.5 text-sm text-gray-500 hover:text-blue-600 transition-colors"
          >
            <RotateCcw size={14} />
            New trip
          </button>
        )}
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
        {/* No plan yet */}
        {step === 'idle' && (
          <div className="max-w-lg mx-auto">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-gray-900 mb-2">Plan your perfect trip</h2>
              <p className="text-gray-500">
                Tell us where you're going and Claude will craft a day-by-day itinerary with
                restaurants, attractions, and a map.
              </p>
            </div>
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6">
              <SearchForm onSubmit={handleSubmit} loading={false} />
            </div>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="max-w-sm mx-auto">
            <PlanningProgress step={step} message={stepMessage} />
          </div>
        )}

        {/* Error */}
        {step === 'error' && (
          <div className="max-w-sm mx-auto text-center py-12">
            <p className="text-red-500 font-medium mb-4">{error}</p>
            <button onClick={reset} className="text-sm text-blue-600 hover:underline">
              Try again
            </button>
          </div>
        )}

        {/* Plan result */}
        {plan && step === 'done' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Left: itinerary */}
            <div className="lg:col-span-3 space-y-5">
              {/* Trip header */}
              <div>
                <h2 className="text-2xl font-bold text-gray-900">
                  {plan.city}, {plan.country}
                </h2>
                <p className="text-gray-500 text-sm mt-1">{plan.days}-day itinerary</p>
              </div>

              {/* Tips */}
              <TipsPanel tips={plan.tips} summary={plan.summary} />

              {/* Day tabs */}
              <div className="flex gap-2">
                {plan.itinerary.map((d) => (
                  <button
                    key={d.day}
                    onClick={() => setSelectedDay(d.day)}
                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                      selectedDay === d.day
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-blue-300'
                    }`}
                  >
                    Day {d.day}
                  </button>
                ))}
              </div>

              {/* Day content */}
              {currentDay && (
                <DayItinerary day={currentDay} onPlaceClick={handlePlaceClick} />
              )}
            </div>

            {/* Right: map (sticky) */}
            <div className="lg:col-span-2">
              <div className="sticky top-6 h-[600px]">
                <MapView
                  day={currentDay}
                  mapCenter={mapFocus || plan.map_center || undefined}
                />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
