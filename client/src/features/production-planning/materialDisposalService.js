import { apiClient } from '@/services/api/apiClient.js'

const BASE = '/production-planning/material-disposal'

export async function downloadMaterialDisposalAttachment(headerId, attachmentId, fileName) {
  const { data } = await apiClient.get(
    `${BASE}/${encodeURIComponent(headerId)}/attachments/${encodeURIComponent(attachmentId)}`,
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
