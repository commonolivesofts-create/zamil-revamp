import { createContext, useContext } from 'react'

/** { me, can(permission), isApprover, isAccountant, reloadMe }, see components/EhPage.jsx. */
export const ExpenseHubContext = createContext(null)

/** The caller's Expense Hub profile; available inside an EhPage. */
export function useExpenseHub() {
  const value = useContext(ExpenseHubContext)
  if (!value) throw new Error('useExpenseHub must be used inside EhPage.')
  return value
}
