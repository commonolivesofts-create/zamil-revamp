import { glDailyRateCsv, parseRows } from './contracts.js';
import { runBipReport as runBip } from './live/bip.js';
import * as livePayables from './live/payables.js';

/** INTEGRATION §1 BIP reports (catalog /Custom/ExpenseHub). */
export const BIP_REPORTS = [
  'EH_HCM_EMPLOYEES',
  'EH_AP_EMPLOYEE_PAYEES',
  'EH_GL_SEGMENT_VALUES',
  'EH_HCM_BUSINESS_TRIPS',
  'EH_PAY_QUICK_PAYS',
  'EH_AP_INVOICE_PAYMENTS',
  'EH_GL_DAILY_RATES',
];

/** A failed Fusion call. retryable = network error, 429 or 5xx (INTEGRATION §2.4). */
export class FusionError extends Error {
  httpStatus;
  retryable;
  constructor(message, httpStatus, retryable) {
    super(message);
    this.httpStatus = httpStatus;
    this.retryable = retryable;
    this.name = 'FusionError';
  }

  static fromStatus(httpStatus, message) {
    return new FusionError(message, httpStatus, httpStatus === 429 || httpStatus >= 500);
  }
}

/**
 * FUSION_MODE=live — M8 (D-33). BIP reports and currency rates (read-only) are live; the
 * Payables invoice calls still fail loudly until they are built and checked in the test pod.
 */
export class LiveFusionClient {
  options;
  mode = 'live';
  constructor(options) {
    this.options = options;
  }
  runBipReport = (report, params) =>
    runBip(
      {
        baseUrl: this.options.baseUrl,
        user: this.options.user,
        password: this.options.password,
        pathPrefix: this.options.bipPathPrefix,
        fetch: this.options.fetch,
      },
      report,
      params,
    );
  /**
   * INT-06: the currencyRates REST resource in the pod cannot be filtered (23 Oct 2026), so
   * rates come from BIP EH_GL_DAILY_RATES, returned in the REST response shape the sync expects.
   */
  getCurrencyRates = async (query) => {
    const res = await this.runBipReport('EH_GL_DAILY_RATES', {
      P_TO_CURRENCY: query.toCurrency,
      P_RATE_TYPE: query.rateType,
      P_FROM_DATE: query.since,
    });
    const items = parseRows(glDailyRateCsv, res.body, 'EH_GL_DAILY_RATES').map((r) => ({
      FromCurrency: r.FROM_CURRENCY,
      ToCurrency: r.TO_CURRENCY,
      UserConversionType: r.RATE_TYPE,
      ConversionDate: r.RATE_DATE,
      ConversionRate: Number(r.RATE),
    }));
    return { body: { items, hasMore: false }, httpStatus: res.httpStatus, raw: res.raw };
  };
  get rest() {
    return {
      baseUrl: this.options.baseUrl,
      user: this.options.user,
      password: this.options.password,
      restVersion: this.options.restVersion,
      fetch: this.options.fetch,
    };
  }
  findInvoices = (invoiceNumber, supplierNumber) =>
    livePayables.findInvoices(this.rest, invoiceNumber, supplierNumber);
  createInvoice = (payload) => livePayables.createInvoice(this.rest, payload);
  addInvoiceAttachment = (invoiceId, file) =>
    livePayables.addInvoiceAttachment(this.rest, invoiceId, file);
  getInvoice = (invoiceId) => livePayables.getInvoice(this.rest, invoiceId);
}
