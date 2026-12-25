import { apiClient } from '@/services/api/apiClient.js'

export async function downloadMaterialDisposalAttachment(
  headerId,
  attachmentId,
  fileName,
  base = '/production-planning/material-disposal',
) {
  const { data } = await apiClient.get(
    `${base}/${encodeURIComponent(headerId)}/attachments/${encodeURIComponent(attachmentId)}`,
    { responseType: 'blob' },
  )
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
