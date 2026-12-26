/**
 * After a refused save, moves the focus to the first field with an error: the Contractor Employee
 * form is longer than the screen. Waits a frame, until React has marked the fields.
 */
export function focusFirstError() {
  requestAnimationFrame(() => document.querySelector('.zrv-dialog [aria-invalid="true"]')?.focus())
}
