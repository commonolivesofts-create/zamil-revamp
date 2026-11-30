import { useResource } from '@/features/security-administration/useAdminData.js'
import { wf2Service } from '../wf2Service.js'

/**
 * Loads everything "Who would approve?" needs for every bound form — published mapping, its key
 * columns and recent records — as soon as the workflow designer opens. The old preview fetched
 * these three calls in sequence only when the Test tab was first shown, which made it appear
 * empty for around twelve seconds.
 */
export default function useWhoProbe(bindings = [], enabled = true) {
  const forms = [...new Map(bindings.map((b) => [b.formId, b])).values()]
  const key =
    enabled && forms.length ? `wf2-who-probe:${forms.map((b) => b.formId).join(',')}` : null
  return useResource(key, async (signal) => {
    const entries = await Promise.all(
      forms.map(async (binding) => {
        const mappings = await wf2Service.listMappings(binding.formId, { signal })
        const published = mappings.find((m) => m.lifecycleState === 'PUBLISHED')
        if (!published)
          return [
            binding.formId,
            { formId: binding.formId, mapping: null, detail: null, samples: [] },
          ]
        const [detail, samples] = await Promise.all([
          wf2Service.getMapping(binding.formId, published.mappingId, { signal }),
          wf2Service.sampleKeys(binding.formId, published.mappingId, { signal }),
        ])
        return [binding.formId, { formId: binding.formId, mapping: published, detail, samples }]
      }),
    )
    return Object.fromEntries(entries)
  })
}
