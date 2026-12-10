import { wf2ReadCache } from './wf2ReadCache.js'
import { wf2Service } from './wf2Service.js'

// A form's published mapping version (from its list of versions), or null when it has none.
export function loadPublishedMappingVersion(formId) {
  return wf2ReadCache.read(`published-mapping-version:${formId}`, async () => {
    const versions = await wf2Service.listMappings(formId)
    return versions.find((version) => version.lifecycleState === 'PUBLISHED') ?? null
  })
}

// The detail of one mapping version.
export function loadMappingDetail(formId, mappingId) {
  return wf2ReadCache.read(`mapping-detail:${formId}:${mappingId}`, () =>
    wf2Service.getMapping(formId, mappingId),
  )
}

// The published mapping of a form and its detail ({ mapping, detail }), or null when the form
// has none. Shared through wf2ReadCache by the template editor, its page (which starts it
// early) and the designer's "Who would approve?".
export async function loadPublishedMapping(formId) {
  const mapping = await loadPublishedMappingVersion(formId)
  if (!mapping) return null
  return { mapping, detail: await loadMappingDetail(formId, mapping.mappingId) }
}

// A form's fields (designer Forms step: adding a form and each bound form's card).
export function loadFormFields(formId) {
  return wf2ReadCache.read(`form-fields:${formId}`, () => wf2Service.formFields(formId))
}
