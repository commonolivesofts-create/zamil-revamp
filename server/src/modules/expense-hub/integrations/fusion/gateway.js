import { withRetry } from '../../lib/retry.js';
import { FusionError } from './client.js';

const RESPONSE_LOG_LIMIT = 32 * 1024;

export class FusionGateway {
  options;
  constructor(options) {
    this.options = options;
  }

  get mode() {
    return this.options.client.mode;
  }

  /** BIP report rows (CSV header → value). */
  bip(iface, report, params = {}) {
    const { fusion } = this.options.config;
    return this.call(
      iface,
      {
        method: 'POST',
        url: `${fusion.baseUrl ?? '(mock)'}/xmlpserver/services/ExternalReportWSSService`,
        request: {
          reportAbsolutePath: `${fusion.bipPathPrefix}/${report}.xdo`,
          format: 'csv',
          params,
        },
      },
      () => this.options.client.runBipReport(report, params),
    );
  }

  currencyRates(query) {
    const { fusion } = this.options.config;
    return this.call(
      'INT-06',
      {
        method: 'GET',
        url: `${fusion.baseUrl ?? '(mock)'}/fscmRestApi/resources/${fusion.restVersion}/currencyRates`,
        request: query,
      },
      () => this.options.client.getCurrencyRates(query),
    );
  }

  rest(path) {
    const { fusion } = this.options.config;
    return `${fusion.baseUrl ?? '(mock)'}/fscmRestApi/resources/${fusion.restVersion}/${path}`;
  }

  /** INT-08 step 1 (idempotency): invoices with this number for this supplier. */
  findInvoices(invoiceNumber, supplierNumber, ref) {
    return this.call(
      'INT-08',
      {
        method: 'GET',
        url: this.rest(
          `invoices?q=InvoiceNumber='${invoiceNumber}';Supplier='${supplierNumber}'&onlyData=true`,
        ),
        request: null,
        direction: 'OUT',
        ...ref,
      },
      () => this.options.client.findInvoices(invoiceNumber, supplierNumber),
    );
  }

  /** INT-08 step 2. */
  createInvoice(payload, ref) {
    return this.call(
      'INT-08',
      { method: 'POST', url: this.rest('invoices'), request: payload, direction: 'OUT', ...ref },
      () => this.options.client.createInvoice(payload),
    );
  }

  /** INT-08 step 4 (OQ-17). The file content is never logged. */
  addInvoiceAttachment(invoiceId, file, ref) {
    return this.call(
      'INT-08',
      {
        method: 'POST',
        url: this.rest(`invoices/${invoiceId}/child/attachments`),
        request: {
          DatatypeCode: 'FILE',
          FileName: file.fileName,
          Title: file.title,
          FileContents: '(omitted)',
        },
        direction: 'OUT',
        ...ref,
      },
      () => this.options.client.addInvoiceAttachment(invoiceId, file),
    );
  }

  /** INT-09. */
  getInvoice(invoiceId, ref) {
    return this.call(
      'INT-09',
      {
        method: 'GET',
        url: this.rest(
          `invoices/${invoiceId}?fields=InvoiceId,InvoiceNumber,ValidationStatus,ApprovalStatus,PaidStatus,CanceledFlag,AmountPaid&onlyData=true`,
        ),
        request: null,
        ...ref,
      },
      () => this.options.client.getInvoice(invoiceId),
    );
  }

  async call(iface, describe, fn) {
    const started = Date.now();
    const outcome = await withRetry(fn, {
      delaysMs: this.options.retryDelaysMs,
      isRetryable: (err) => err instanceof FusionError && err.retryable,
      sleep: this.options.sleep,
    });
    const durationMs = Date.now() - started;

    await this.options.data.withTransaction((r) =>
      r.integrationLog.insert({
        interface: iface,
        direction: describe.direction ?? 'IN',
        refType: describe.refType ?? null,
        refId: describe.refId ?? null,
        httpMethod: describe.method,
        url: describe.url,
        request: describe.request,
        response: outcome.ok
          ? outcome.value.raw.slice(0, RESPONSE_LOG_LIMIT)
          : errorMessage(outcome.error).slice(0, RESPONSE_LOG_LIMIT),
        httpStatus: outcome.ok
          ? outcome.value.httpStatus
          : outcome.error instanceof FusionError
            ? outcome.error.httpStatus
            : null,
        status: outcome.ok ? 'OK' : 'ERROR',
        retries: outcome.retries,
        durationMs,
      }),
    );

    if (!outcome.ok) throw outcome.error;
    return outcome.value.body;
  }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
