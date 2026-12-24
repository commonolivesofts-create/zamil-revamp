// Quality & Technical: routes, breadcrumb and data source.
//
// Phase 1 has no backend. The in-memory demo adapter is used in development builds only;
// a production build always asks the API, so it can never show sample records. Visibility is
// separate (VITE_FEATURE_QUALITY_TECHNICAL in the registry). `import.meta.env` is absent
// under plain Node, which the native tests use.
export const resolveQualityDemo = (values = {}) => values.DEV === true

export const QT_DEMO = resolveQualityDemo(import.meta.env ?? {})

export const QT_BREADCRUMB = Object.freeze(['Quality & Technical'])

export const QT_PATHS = Object.freeze({
  dashboard: '/quality-technical/dashboard',
  toolTrial: '/quality-technical/tool-trial',
  trial: '/quality-technical/trial',
  validation: '/quality-technical/validation',
})
export const reportPath = (path) => `${path}/report`
export const consumptionPath = (path, id) => `${path}/${id}/consumption`
