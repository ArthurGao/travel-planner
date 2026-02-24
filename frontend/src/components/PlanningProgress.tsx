import { Cloud, MapPin, Brain, CheckCircle } from 'lucide-react'
import { PlanStep } from '../types'

interface Props {
  step: PlanStep
  message: string
}

const STEPS: { key: PlanStep; label: string; icon: React.ReactNode }[] = [
  { key: 'weather', label: 'Checking weather', icon: <Cloud size={18} /> },
  { key: 'places', label: 'Finding places', icon: <MapPin size={18} /> },
  { key: 'planning', label: 'Claude is planning', icon: <Brain size={18} /> },
  { key: 'done', label: 'Done!', icon: <CheckCircle size={18} /> },
]

const ORDER: PlanStep[] = ['weather', 'places', 'planning', 'done']

export function PlanningProgress({ step, message }: Props) {
  const currentIdx = ORDER.indexOf(step)

  return (
    <div className="flex flex-col items-center py-12 px-6">
      <div className="w-16 h-16 rounded-full bg-blue-100 flex items-center justify-center mb-6 animate-pulse">
        <Brain size={32} className="text-blue-600" />
      </div>

      <h2 className="text-xl font-bold text-gray-800 mb-2">Planning your trip</h2>
      <p className="text-gray-500 text-sm mb-8 text-center">{message || 'Working on it...'}</p>

      <div className="w-full max-w-xs space-y-3">
        {STEPS.map((s, idx) => {
          const done = idx < currentIdx
          const active = s.key === step

          return (
            <div
              key={s.key}
              className={`flex items-center gap-3 p-3 rounded-xl transition-all ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : done
                  ? 'text-green-600'
                  : 'text-gray-300'
              }`}
            >
              <span className={active ? 'animate-bounce' : ''}>{s.icon}</span>
              <span className="text-sm font-medium">{s.label}</span>
              {done && <CheckCircle size={14} className="ml-auto text-green-500" />}
              {active && (
                <span className="ml-auto flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce"
                      style={{ animationDelay: `${i * 0.15}s` }}
                    />
                  ))}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
