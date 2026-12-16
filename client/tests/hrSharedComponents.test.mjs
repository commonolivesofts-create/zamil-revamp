// Shared HR form components (features/hr-recruitment/shared): options added for
// the employee-services screens. Every option defaults to the earlier
// behaviour, so the existing HR pages are unchanged except for title
// wrapping. Source and stylesheet checks; no DOM is used.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { titleWords } from '../src/features/hr/recruitment/shared/hrFormat.js'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const SHARED = '../src/features/hr/recruitment/shared/components/'
const CSS = '../src/styles/hr-recruitment.css'
const ESF_CSS = '../src/styles/hr-employee-services-forms.css'

test('titleWords: one group per word; the animation index counts the spaces, as before', () => {
  assert.deepEqual(titleWords('Personnel Record Change'), [
    { text: 'Personnel', start: 0 },
    { text: 'Record', start: 10 },
    { text: 'Change', start: 17 },
  ])
  assert.deepEqual(titleWords('Offer'), [{ text: 'Offer', start: 0 }])
  assert.deepEqual(titleWords(''), [{ text: '', start: 0 }])
  // The last character keeps the index it had when the title was split per character.
  const title = 'Periodwise Employees'
  const words = titleWords(title)
  const last = words.at(-1)
  assert.equal(last.start + last.text.length - 1, title.length - 1)
})

test('page titles wrap between words only, on every HR page (one shared header)', async () => {
  const shell = await read(`${SHARED}RecruitmentShell.jsx`)
  assert.match(shell, /titleWords\(title\)\.map\(\(word, index, words\) => \(/)
  assert.match(shell, /<span key=\{index\} className="zrv-hr-word" aria-hidden="true">/)
  assert.match(shell, /style=\{\{ '--i': word\.start \+ offset \}\}/)
  assert.doesNotMatch(shell, /title\.split\(''\)/, 'no per-character split across words')
  assert.match(
    shell,
    /<h1 className="zrv-hr-title" aria-label=\{title\}>/,
    'the heading keeps its accessible name',
  )
  const css = await read(CSS)
  assert.match(css, /\.zrv-hr-word\s*\{\s*display:\s*inline-block;\s*white-space:\s*nowrap;\s*\}/)
  assert.match(
    css,
    /\.zrv-hr-word\s*>\s*span\s*\{\s*display:\s*inline-block;\s*animation:\s*zrv-hr-char/,
  )
})

test('step track: one column per step (--n), defaulting to the earlier four', async () => {
  const shell = await read(`${SHARED}RecruitmentShell.jsx`)
  assert.match(shell, /style=\{\{ '--step': step, '--n': steps\.length \}\}/)
  const css = await read(CSS)
  assert.match(
    css,
    /\.zrv-hr-track \{[^}]*grid-template-columns: repeat\(var\(--n, 4\), minmax\(0, 1fr\)\);/,
  )
  assert.match(
    css,
    /\.zrv-hr-track__fill \{[^}]*width: calc\(\(100% - 20px - \(var\(--n, 4\) - 1\) \* 10px\) \/ var\(--n, 4\)\);/,
  )
  // With four steps the fill width equals the earlier (100% - 50px) / 4.
  const fillOffset = (n) => 20 + (n - 1) * 10
  assert.equal(fillOffset(4), 50)
  assert.equal(fillOffset(3), 40)
})

test('RecruitmentShell options: flow, compact and banner default to the earlier layout', async () => {
  const shell = (await read(`${SHARED}RecruitmentShell.jsx`)).replace(/\s+/g, ' ')
  assert.match(
    shell,
    /flow = true, compact = false, banner = null, breadcrumb, lockedSteps = \[\], onContinue, feedbackMode = ['"]toast['"], .*children,/,
  )
  assert.match(shell, /pending, pendingMessage/)
  assert.match(shell, /secondaryAction/)
  assert.match(
    shell,
    /className=\{`zrv-hr zrv-hr--\$\{current\} zrv-hr--responsive\$\{compact \? ' zrv-hr--compact' : ''\}`\}/,
  )
  assert.match(shell, /@\/styles\/hr-recruitment-responsive\.css/)
  assert.match(shell, /\{flow && <FlowNav current=\{current\} status=\{flowStatus\} \/>\}/)
  assert.match(
    shell,
    /<div className="zrv-hr-toolbar__actions">[\s\S]*\{approval && !demo && approvalReady && !pending && <RecordApproval \/>\}\s*<\/div>/,
    'the V2 approval action is shown only for a saved, ready form',
  )
  assert.match(
    shell,
    /<div hidden=\{lookupBlocking\}>\{ticket\}\{banner\}<\/div>/,
    'the ticket and banner sit between the toolbar and the step track',
  )
  assert.match(
    shell,
    /<RecruitmentHeader title=\{title\} subtitle=\{subtitle\} demo=\{demo\} breadcrumb=\{breadcrumb\} \/>/,
  )
  assert.match(
    shell,
    /breadcrumb = COMMON_TEXT\.breadcrumb, demo = false, rightContent = null,?\s*\}/,
    'an undefined breadcrumb keeps the recruitment one',
  )
  const css = await read(CSS)
  for (const rule of [
    '.zrv-hr--compact .zrv-hr-title',
    '.zrv-hr--compact .zrv-hr-track__fill',
    '.zrv-hr--compact .zrv-hr-panel',
    '.zrv-hr--compact .zrv-hr-input',
  ]) {
    assert.ok(css.includes(`${rule} {`), rule)
  }
  assert.match(
    css,
    /\.zrv-hr--compact \.zrv-hr-track__fill\s*\{[^}]*width:\s*calc\(\(100% - 12px - \(var\(--n, 4\) - 1\) \* 6px\) \/ var\(--n, 4\)\);\s*transform:\s*translateX\(calc\(var\(--step\) \* \(100% \+ 6px\)\)\);/,
  )
  // Every compact rule is scoped to the opt-in class.
  const compactBlock = css.slice(
    css.indexOf('/* compact frame'),
    css.indexOf('/* tight employee picker'),
  )
  const selectors = compactBlock
    .split('\n')
    .filter((line) => line.includes('{'))
    .map((line) => line.slice(0, line.indexOf('{')))
  assert.ok(
    selectors.length >= 20 &&
      selectors.every((selector) => selector.startsWith('.zrv-hr--compact')),
  )
})

test('InsightReport uses the shared responsive report layout', async () => {
  const report = await read(`${SHARED}InsightReport.jsx`)
  assert.match(report, /@\/styles\/hr-recruitment-responsive\.css/)
  assert.match(report, /zrv-ir zrv-ir--fitted zrv-ir--responsive/)
})

test('RecruitmentLoader options: flow, identify and breadcrumb keep the recruitment defaults', async () => {
  const loader = (await read(`${SHARED}RecruitmentLoader.jsx`)).replace(/\s+/g, ' ')
  assert.match(
    loader,
    /flow = true, identify = identifyDemoUser, breadcrumb, beforeReadyKey, beforeReadyLoad, children,/,
  )
  assert.match(loader, /\{flow && <FlowNav current=\{current\} \/>\}/)
  assert.match(
    loader,
    /useEffect\(\(\) => identify\(user\?\.fullName\), \[identify, user\?\.fullName\]\)/,
  )
  assert.match(
    loader,
    /<RecruitmentHeader title=\{title\} subtitle=\{subtitle\} demo=\{demo\} breadcrumb=\{breadcrumb\} \/>/,
  )
})

test('EmployeePicker options: tight variant and a separate cache-key prefix', async () => {
  const picker = await read(`${SHARED}EmployeePicker.jsx`)
  assert.match(picker, /searchService,/)
  assert.match(picker, /placeholder = PICKER_TEXT\.placeholder/)
  assert.match(picker, /tight = false/)
  assert.match(picker, /disabled = false/)
  assert.match(picker, /loading = false/)
  assert.match(picker, /cacheKey = ["']hr-employees["']/)
  assert.match(
    picker,
    /pendingSearch = open && search !== query\.trim\(\)/,
    'debounced input shows a pending search immediately',
  )
  assert.match(
    picker,
    /const waitingForOptions = loading \|\| \(open && \(pendingSearch \|\| results\.status === ["']loading["']\)\)/,
    'loading is detected for the field status and placeholder',
  )
  assert.match(
    picker,
    /placeholder=\{waitingForOptions && !query \? ["']Loading options…["'] : placeholder\}/,
  )
  assert.match(picker, /hidden=\{waitingForOptions \|\| failedToLoad\}/)
  assert.match(picker, /className=\{\s*fieldStatus\s*\? `zrv-hr-field-loading/)
  assert.doesNotMatch(picker, /waitingForOptions && \(\s*<li/)
  assert.match(
    picker,
    /useResource\(\s*open\s*\?\s*`\$\{cacheKey\}:\$\{search\.toLowerCase\(\)\}`\s*:\s*null,/,
  )
  assert.match(picker, /zrv-hr-combo\$\{tight \? ["'] zrv-hr-combo--tight["'] : ["']["']\}/)
  assert.match(
    picker,
    /!tight &&\s*\(?\s*<span\s+className="zrv-hr-combo__av"\s+aria-hidden="true">/,
  )
  // Listbox semantics are unchanged in both variants.
  assert.match(picker, /role="combobox"/)
  assert.match(picker, /role="listbox"/)
  assert.match(picker, /const viewportWidth = window\.innerWidth/)
  assert.match(picker, /zIndex: 30/)
  assert.match(picker, /maxHeight: Math\.min\(280, availableHeight\)/)
  const css = await read(CSS)
  assert.match(css, /\.zrv-hr-combo--tight \.zrv-hr-combo__list\s*\{\s*left:\s*0;\s*\}/)
  const inputs = await read(`${SHARED}RecruitmentInputs.jsx`)
  assert.match(
    inputs,
    /placeholder=\{busy && !displayedValue \? 'Loading options\.\.\.' : placeholder\}/,
  )
  assert.match(inputs, /hidden=\{busy\}/)
  assert.match(inputs, /className="zrv-hr-field-loading" role="status" aria-live="polite"/)
  assert.match(inputs, /const viewportWidth = window\.innerWidth/)
  assert.match(inputs, /zIndex: 30/)
  assert.match(inputs, /maxHeight: Math\.min\(280, availableHeight\)/)
  assert.doesNotMatch(inputs, /\{busy && \(\s*<li/)
})

test('EmployeePicker cancels a delayed blur when the field is reopened', async () => {
  const picker = (await read(`${SHARED}EmployeePicker.jsx`)).replace(/\s+/g, ' ')
  assert.match(picker, /const blurTimer = useRef\(null\)/)
  assert.match(picker, /useEffect\(\(\) => \(\) => clearTimeout\(blurTimer\.current\), \[\]\)/)
  assert.match(
    picker,
    /const openPicker = \(\) => \{ clearBlurTimer\(\) if \(disabled \|\| open\) return setOpen\(true\)/,
  )
  assert.match(picker, /onFocus=\{openPicker\}/)
  assert.match(picker, /onClick=\{openPicker\}/)
  assert.match(picker, /onBlur=\{\(\) => \{ clearBlurTimer\(\) blurTimer\.current = setTimeout/)
  assert.match(picker, /const pick = \(employee\) => \{ clearBlurTimer\(\) onPick\(employee\)/)
})

test('onboarding forms keep the full recruitment frame and navigation', async () => {
  const pages = [
    'orientation-training/OrientationPage.jsx',
    'probation-evaluation/ProbationPage.jsx',
  ]
  for (const page of pages) {
    const source = await read(`../src/features/hr/recruitment/${page}`)
    assert.doesNotMatch(source, /flow=\{false\}/, page)
    const shellTags = source.match(/<RecruitmentShell\b[\s\S]*?>/g) ?? []
    assert.ok(
      shellTags.length > 0 && shellTags.every((tag) => !/\bcompact\b/.test(tag)),
      `${page}: RecruitmentShell is not compact`,
    )
  }
})

test('requisition replacement uses its live-search employee picker', async () => {
  const source = await read(
    '../src/features/hr/recruitment/personnel-requisition/RequisitionPage.jsx',
  )
  assert.match(
    source,
    /<EmployeePicker\s+id="rq-rep"\s+label=\{T\.labels\.replacementFor\}\s+required\s+tight/,
  )
  assert.match(source, /cacheKey="requisition-replacement-employees"/)
  assert.match(source, /service\.searchReplacementEmployees\(query, options\)/)
})

test('form section headings share one header style, not an input-label style', async () => {
  const css = await read(CSS)
  const heading = css.match(/\.zrv-hr-subh\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(heading, /display:\s*flex/)
  assert.match(heading, /color:\s*var\(--zrv-hr-accent-text\)/)
  assert.match(heading, /font-size:\s*16px/)
  assert.match(heading, /font-weight:\s*800/)
  assert.match(heading, /letter-spacing:\s*-0\.025em/)
  assert.match(css, /\.zrv-hr-subh::before\s*\{[^}]*background:\s*var\(--zrv-hr-accent\)/)
  assert.match(css, /\.zrv-hr-subh::after\s*\{[^}]*background:\s*var\(--line\)/)
  // The dense-form override may tighten spacing, but must not drop any form's
  // heading back to the 13px input-label size it used to have.
  const dense = css.match(/:is\([^)]*\)\s*\.zrv-hr-subh\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.ok(dense, 'the dense-form spacing override exists')
  assert.doesNotMatch(dense, /font-size/)

  // Recruitment and employee-services forms use the same shared class.
  for (const page of [
    'hr/recruitment/interview-assessment/InterviewPage.jsx',
    'hr/recruitment/employment-offer/OfferPage.jsx',
    'hr/recruitment/orientation-training/OrientationPage.jsx',
    'hr/employee-services/employee-clearance/ClearancePage.jsx',
    'hr/employee-services/personal-status-change/RecordChangePage.jsx',
    'hr/talent-management/performance-appraisal/AppraisalPage.jsx',
    'hr/employee-services/project-charter/CharterPage.jsx',
    'hr/letters/business-visa-letter/BusinessVisaLetterPage.jsx',
    'hr/letters/tourist-visa-letter/TouristVisaPage.jsx',
    'hr/letters/warning-letter/WarningLetterPage.jsx',
  ]) {
    const source = await read(`../src/features/${page}`)
    assert.match(source, /<h3 className="zrv-hr-subh(?: zrv-hr-mt)?">/, page)
  }

  // Employee-services forms use a second shared head (with a pill/counter in
  // the same row); it must carry the same header scale and theme accents.
  const esf = await read(ESF_CSS)
  const esfHeading = esf.match(/\.zrv-hr-esf-sectionhead h2\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(esfHeading, /display:\s*flex/)
  assert.match(esfHeading, /color:\s*var\(--zrv-hr-accent-text\)/)
  assert.match(esfHeading, /font-size:\s*16px/)
  assert.match(esfHeading, /font-weight:\s*800/)
  assert.match(esfHeading, /letter-spacing:\s*-0\.025em/)
  assert.match(
    esf,
    /\.zrv-hr-esf-sectionhead h2::before\s*\{[^}]*background:\s*var\(--zrv-hr-accent\)/,
  )
  assert.match(esf, /\.zrv-hr-esf-sectionhead h2::after\s*\{[^}]*background:\s*var\(--line\)/)
  for (const page of [
    'hr/letters/salary-certificate/SalaryCertificatePage.jsx',
    'hr/letters/tourist-visa-letter/TouristVisaPage.jsx',
    'hr/letters/business-visa-request/BusinessVisaPage.jsx',
    'hr/employee-services/sick-leave/SickLeavePage.jsx',
  ]) {
    const source = await read(`../src/features/${page}`)
    assert.match(source, /<div className="zrv-hr-esf-sectionhead">\s*<h2>/, page)
  }
})
