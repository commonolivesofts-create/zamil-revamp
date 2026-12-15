// Loading ownership: one skeleton per navigation. The route fallback must show
// the same skeleton shape as the page's own loading state, and after the page
// has loaded, filter/page/refresh changes must keep the visible content.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('dashboard routes use their exact skeleton without a nested generic fallback', async () => {
  const routeLoading = await read('components/feedback/RouteLoading.jsx')
  assert.match(routeLoading, /import RecruitmentDashboardSkeleton/)
  assert.match(routeLoading, /import TalentDashboardSkeleton/)
  assert.doesNotMatch(routeLoading, /const LazySkeleton/)
  const recruitmentSkeleton = await read(
    'features/hr/recruitment/recruitment-dashboard/RecruitmentDashboardSkeleton.jsx',
  )
  assert.doesNotMatch(recruitmentSkeleton, /hr-recruitment-dashboard\.css/)
  const talentSkeleton = await read(
    'features/hr/talent-management/talent-dashboard/TalentDashboardSkeleton.jsx',
  )
  assert.doesNotMatch(talentSkeleton, /hr-talent-dashboard\.css/)
})

test('recruitment form routes show the recruitment frame skeleton', async () => {
  const routeLoading = await read('components/feedback/RouteLoading.jsx')
  assert.match(routeLoading, /import RecruitmentRouteSkeleton/)
  assert.match(routeLoading, /RECRUITMENT_FORM_ROUTES\.has\(route\?\.id\)/)
  assert.match(routeLoading, /<RecruitmentRouteSkeleton/)
  const loader = await read('features/hr/recruitment/shared/components/RecruitmentLoader.jsx')
  assert.match(
    loader,
    /<ContentSkeleton variant="form" label=\{`Loading \$\{title\}`\} pageChrome=\{false\} \/>/,
  )
  const routeSkeleton = await read('components/feedback/RecruitmentRouteSkeleton.jsx')
  assert.match(routeSkeleton, /<ContentSkeleton variant="form"/)
})

test('performance appraisal keeps one skeleton until the team is ready', async () => {
  const loader = await read('features/hr/recruitment/shared/components/RecruitmentLoader.jsx')
  // The optional before-ready load runs inside the loader frame, so the page
  // skeleton stays up until lookups, record and the extra load are all ready.
  assert.match(loader, /beforeReadyKey/)
  assert.match(loader, /const extra = useResource\(extraKey \?\? null, extraLoad\)/)
  assert.match(loader, /if \(extraKey && extra\.status !== 'ready'\)/)
  assert.match(loader, /beforeData: extra\?\.data \?\? null/)
  const page = await read('features/hr/talent-management/performance-appraisal/AppraisalPage.jsx')
  assert.match(page, /beforeReadyKey=\{\(lookups, record\) => \{/)
  assert.match(page, /beforeReadyLoad=\{\(lookups, record\) => \{/)
  assert.match(page, /initialTeam=\{beforeData\}/)
  // No second editor pass draws its own skeleton after the loader frame.
  assert.doesNotMatch(page, /function AppraisalEditor/)
  assert.doesNotMatch(page, /resource=\{team\}[\s\S]*?loadingTeam/)
})

test('report pages reuse the route report skeleton once and keep rows on refresh', async () => {
  const report = await read('features/hr/recruitment/shared/components/InsightReport.jsx')
  assert.match(report, /records = useResource\([\s\S]*?keepPreviousData: true/)
  assert.match(report, /overview = useResource\([\s\S]*?keepPreviousData: true/)
  assert.match(
    report,
    /if \(records\.status === 'loading' && !records\.data && !requiredDataFailure\)/,
  )
  assert.match(
    report,
    /<ContentSkeleton variant="table" label=\{`Loading \$\{title\}`\} pageChrome stats \/>/,
  )
  assert.match(report, /records\.refreshing &&/)
})

test('useResource supports keeping previous data with a refreshing flag', async () => {
  const hook = await read('features/security-administration/useAdminData.js')
  assert.match(hook, /keepPreviousData = false/)
  assert.match(
    hook,
    /if \(keepPreviousData && result\.status === 'ready' && result\.data !== null\)/,
  )
  assert.match(hook, /refreshing: true,[\s\S]*?stale: true/)
})

test('dashboard refresh and period changes keep current figures visible', async () => {
  const page = await read(
    'features/hr/recruitment/recruitment-dashboard/RecruitmentDashboardPage.jsx',
  )
  assert.match(page, /const keep = \{ keepPreviousData: true \}/)
  assert.match(page, /if \(initialLoading\) return <RecruitmentDashboardSkeleton \/>/)
  assert.match(page, /resource\.status === 'loading' \|\| resource\.refreshing/)
})

test('every HR form keeps one skeleton from navigation to content', async () => {
  const requisition = await read(
    'features/hr/recruitment/personnel-requisition/RequisitionPage.jsx',
  )
  assert.doesNotMatch(requisition, /ContentSkeleton/)
  const interview = await read(
    'features/hr/recruitment/interview-assessment/InterviewPage.jsx',
  )
  assert.doesNotMatch(interview, /ContentSkeleton/)
  const offer = await read('features/hr/recruitment/employment-offer/OfferPage.jsx')
  assert.doesNotMatch(offer, /Loading offer options/)
  const survey = await read('features/hr/employee-services/employee-survey/SurveyFormPage.jsx')
  assert.match(survey, /<ContentSkeleton variant=.form./)
  const routeLoading = await read('components/feedback/RouteLoading.jsx')
  assert.match(routeLoading, /hr-survey-form/)
  assert.match(routeLoading, /<RecruitmentRouteSkeleton flow=\{false\}/)
})
