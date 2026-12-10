// PICKER_TEXT: part of the HR recruitment screen text, split per screen so each page downloads only
// its own strings. See ../hrRecruitmentText.js for the conventions.

export const PICKER_TEXT = Object.freeze({
  placeholder: 'Type a name or employee number…',
  searching: 'Searching…',
  noMatch: 'No match',
  failed: 'Employees could not be loaded.',
  results: (count) => `${count} employee${count === 1 ? '' : 's'} found`,
  option: (employee) => [employee.position, employee.section].filter(Boolean).join(' · '),
})
