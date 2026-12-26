// Single source of truth for celebration kinds. New celebration kinds (e.g.
// employee of the month) are added here only; the tracking tables and
// generic repositories need no change.
export const CELEBRATION_TYPE = Object.freeze({
  BIRTHDAY: 'BIRTHDAY',
  WORK_ANNIVERSARY: 'WORK_ANNIVERSARY',
});
