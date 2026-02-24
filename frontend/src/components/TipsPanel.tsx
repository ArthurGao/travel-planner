import { Lightbulb } from 'lucide-react'

interface Props {
  tips: string[]
  summary: string
}

export function TipsPanel({ tips, summary }: Props) {
  return (
    <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl p-5 border border-blue-100">
      <h3 className="font-bold text-gray-800 mb-2">About your trip</h3>
      <p className="text-sm text-gray-600 leading-relaxed mb-4">{summary}</p>

      {tips.length > 0 && (
        <>
          <h4 className="font-semibold text-gray-700 text-sm mb-2 flex items-center gap-1">
            <Lightbulb size={14} className="text-amber-500" />
            Local Tips
          </h4>
          <ul className="space-y-2">
            {tips.map((tip, i) => (
              <li key={i} className="flex gap-2 text-sm text-gray-600">
                <span className="text-blue-500 font-bold shrink-0">·</span>
                {tip}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
