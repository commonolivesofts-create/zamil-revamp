import { createContext, useContext } from 'react'

/** { me, reloadMe }: the signed-in person's Training Hub profile (GET /me). */
export const TrainingHubContext = createContext(null)

/** The caller's Training Hub profile; available inside a ThPage. */
export function useTrainingHub() {
  const value = useContext(TrainingHubContext)
  if (!value) throw new Error('useTrainingHub must be used inside ThPage.')
  return value
}
