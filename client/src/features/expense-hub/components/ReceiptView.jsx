import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { claimsService } from '../services/claimsService.js'
import { EhDialog } from './EhDialogs.jsx'
import { downloadReceipt, receiptPages } from './receiptFile.js'

const loadReceipt = (receipt) => async (signal) => {
  const blob = await claimsService.receiptFile(receipt.receiptId, signal)
  return { blob, ...(await receiptPages(blob, receipt.mime || blob.type)) }
}

/** The receipt's picture or PDF pages, with zoom and download. `receipt`: { receiptId, mime, originalName }. */
export function ReceiptView({ receipt }) {
  const [zoomed, setZoomed] = useState(false)
  const file = useResource(`expense-hub:receipt:${receipt.receiptId}`, loadReceipt(receipt))
  const name = receipt.originalName
  return (
    <figure className={`eh-receipt${zoomed ? ' eh-receipt--zoomed' : ''}`}>
      {/* Focusable: a zoomed or long receipt scrolls inside its frame. */}
      <div className="eh-receipt__frame" tabIndex={0} role="group" aria-label={`Receipt ${name}`}>
        {file.status === 'loading' ? (
          <span className="eh-receipt__wait" role="status">
            <span className="zrv-hr-sr">Loading the receipt</span>
          </span>
        ) : (
          <ResourceState resource={file} label="the receipt">
            {(data) =>
              data.pages.map((src, index) => (
                <img
                  key={index}
                  src={src}
                  alt={data.total > 1 ? `Receipt ${name}, page ${index + 1}` : `Receipt ${name}`}
                />
              ))
            }
          </ResourceState>
        )}
      </div>
      {file.data && (
        <figcaption>
          <span title={name}>{name}</span>
          {file.data.total > file.data.pages.length && (
            <em>
              First {file.data.pages.length} of {file.data.total} pages
            </em>
          )}
          <button
            type="button"
            className="zrv-ir-btn"
            aria-pressed={zoomed}
            onClick={() => setZoomed((value) => !value)}
          >
            <OrvexaIcon name={zoomed ? 'zoom-out' : 'zoom-in'} size={15} />
            {zoomed ? 'Fit' : 'Zoom in'}
          </button>
          <button
            type="button"
            className="zrv-ir-btn"
            onClick={() => downloadReceipt(file.data.blob, name)}
          >
            <OrvexaIcon name="download" size={15} />
            Download
          </button>
        </figcaption>
      )}
    </figure>
  )
}

/** The receipt in a dialog (report lines). */
export const ReceiptDialog = ({ receipt, onClose }) => (
  <EhDialog title="Receipt" wide onClose={onClose}>
    <ReceiptView receipt={receipt} />
    <div className="zrv-dialog__actions">
      <button type="button" className="btn-secondary" onClick={onClose}>
        Close
      </button>
    </div>
  </EhDialog>
)
