import { create } from 'zustand'
import { TravelPlan, PlanStep } from '../types'

interface TravelStore {
  plan: TravelPlan | null
  step: PlanStep
  stepMessage: string
  error: string | null
  selectedDay: number
  selectedPlace: string | null

  setPlan: (plan: TravelPlan) => void
  setStep: (step: PlanStep, message?: string) => void
  setError: (error: string) => void
  setSelectedDay: (day: number) => void
  setSelectedPlace: (placeId: string | null) => void
  reset: () => void
}

export const useTravelStore = create<TravelStore>((set) => ({
  plan: null,
  step: 'idle',
  stepMessage: '',
  error: null,
  selectedDay: 1,
  selectedPlace: null,

  setPlan: (plan) => set({ plan, step: 'done', error: null }),
  setStep: (step, message = '') => set({ step, stepMessage: message }),
  setError: (error) => set({ step: 'error', error }),
  setSelectedDay: (day) => set({ selectedDay: day }),
  setSelectedPlace: (placeId) => set({ selectedPlace: placeId }),
  reset: () => set({ plan: null, step: 'idle', error: null, selectedDay: 1 }),
}))
