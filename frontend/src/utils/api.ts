import { TravelRequest, TravelPlan, PlanStep } from '../types'

const API_URL = import.meta.env.VITE_API_URL || ''

export async function generatePlan(request: TravelRequest): Promise<TravelPlan> {
  const res = await fetch(`${API_URL}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || 'Failed to generate plan')
  }
  return res.json()
}

export async function generatePlanStream(
  request: TravelRequest,
  onStep: (step: PlanStep, message: string) => void,
  onDone: (plan: TravelPlan) => void,
  onError: (msg: string) => void,
): Promise<void> {
  const res = await fetch(`${API_URL}/api/plan/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (line.startsWith('event: ')) {
        // event type handled by next data line
      } else if (line.startsWith('data: ')) {
        try {
          const data = JSON.parse(line.slice(6))
          if (data.step) onStep(data.step as PlanStep, data.message || '')
          if (data.plan) onDone(data.plan as TravelPlan)
          if (data.message && !data.plan && !data.step) onError(data.message)
        } catch {
          // ignore parse errors
        }
      }
    }
  }
}
