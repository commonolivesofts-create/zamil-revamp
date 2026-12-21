import { createContext } from 'react'

// Lets feedback rendered inside a dialog announce the failure globally before closing it.
export const DialogErrorContext = createContext(null)
