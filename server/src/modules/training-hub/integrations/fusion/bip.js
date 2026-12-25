// BIP runReport over SOAP 1.2 (ExternalReportWSSService), data-XML output — ported from the hub's
// integrations/fusion/bip.ts. Read-only. The password never reaches a log or an error message.

export class FusionError extends Error {
  constructor(message, httpStatus, retryable) {
    super(message);
    this.name = 'FusionError';
    this.httpStatus = httpStatus;
    this.retryable = retryable;
  }
}

const NS = 'http://xmlns.oracle.com/oxp/service/PublicReportService';
const XML_ESCAPES = { '<': 'lt', '>': 'gt', '&': 'amp', "'": 'apos', '"': 'quot' };
const xml = (s) => s.replace(/[<>&'"]/g, (c) => `&${XML_ESCAPES[c]};`);

/** SOAP 1.2 runReport request. Empty parameters are left out (the data model's default applies). */
export function runReportEnvelope(reportPath, params) {
  const items = Object.entries(params)
    .filter(([, v]) => v !== '')
    .map(
      ([name, value]) =>
        `<pub:item><pub:name>${xml(name)}</pub:name><pub:values><pub:item>${xml(value)}</pub:item></pub:values></pub:item>`,
    )
    .join('');
  return (
    `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:pub="${NS}">` +
    `<soap:Header/><soap:Body><pub:runReport><pub:reportRequest>` +
    // Data XML needs no layout in the report (a layout-less report refuses "csv").
    `<pub:attributeFormat>xml</pub:attributeFormat>` +
    `<pub:flattenXML>false</pub:flattenXML>` +
    `<pub:parameterNameValues>${items}</pub:parameterNameValues>` +
    `<pub:reportAbsolutePath>${xml(reportPath)}</pub:reportAbsolutePath>` +
    `<pub:sizeOfDataChunkDownload>-1</pub:sizeOfDataChunkDownload>` +
    `</pub:reportRequest><pub:appParams></pub:appParams></pub:runReport></soap:Body></soap:Envelope>`
  );
}

const tag = (body, name) =>
  new RegExp(`<(?:[\\w-]+:)?${name}[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`).exec(body)?.[1];

/** The fault text of a SOAP 1.1/1.2 fault, without markup. */
export function soapFault(body) {
  const text = tag(body, 'Text') ?? tag(body, 'faultstring');
  if (text === undefined) return null;
  return text
    .replace(/<[^>]+>/g, '')
    .trim()
    .slice(0, 500);
}

const ENTITIES = { lt: '<', gt: '>', amp: '&', apos: "'", quot: '"' };
const unescapeXml = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(lt|gt|amp|apos|quot|#\d+|#x[0-9a-f]+);/gi, (_, e) => {
      if (e[0] !== '#') return ENTITIES[e.toLowerCase()];
      return String.fromCodePoint(
        e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)),
      );
    });

/** BIP data XML (DATA_DS / G_1 rows of flat elements) → rows keyed by element name. */
export function parseDataXml(text) {
  const rows = [];
  // A row = an element whose children are all plain fields (BIP nests rows in list wrappers).
  const ROW =
    /<([A-Za-z_][\w.-]*)>((?:\s*(?:<[A-Za-z_][\w.-]*\s*\/>|<([A-Za-z_][\w.-]*)>(?:[^<]|<!\[CDATA\[[\s\S]*?\]\]>)*<\/\3>))+\s*)<\/\1>/g;
  // An empty result is the root holding only parameters / <ROWSET/>: never a row itself.
  const rootName = /<([A-Za-z_][\w.-]*)/.exec(text.replace(/<\?xml[^>]*\?>/, ''))?.[1];
  for (const [, name, inner] of text.matchAll(ROW)) {
    if (name === rootName) continue;
    const row = {};
    for (const m of inner.matchAll(
      /<([A-Za-z_][\w.-]*)\s*\/>|<([A-Za-z_][\w.-]*)>([\s\S]*?)<\/\2>/g,
    )) {
      if (m[1]) row[m[1]] = '';
      else row[m[2]] = unescapeXml(m[3]).trim();
    }
    rows.push(row);
  }
  return rows;
}

/** reportBytes (base64 data XML) → rows. */
export function parseRunReportResponse(body) {
  const bytes = tag(body, 'reportBytes');
  if (bytes === undefined) throw new FusionError('BIP response has no reportBytes.', 200, false);
  const text = Buffer.from(bytes.replace(/\s+/g, ''), 'base64')
    .toString('utf8')
    .replace(/^\uFEFF/, '');
  if (text.trim() === '') return [];
  if (!text.trimStart().startsWith('<')) {
    throw new FusionError(
      'BIP returned CSV — the report must have no layout (data XML).',
      200,
      false,
    );
  }
  return parseDataXml(text);
}

/**
 * @param {{ baseUrl: string, user: string, password: string, timeoutMs?: number, fetch?: Function }} conn
 * @param {string} report absolute catalog path, e.g. /Custom/TrainingHub/TH_HCM_EMPLOYEES.xdo
 */
export async function runBipReport(conn, report, params) {
  const doFetch = conn.fetch ?? fetch;
  const url = `${conn.baseUrl.replace(/\/+$/, '')}/xmlpserver/services/ExternalReportWSSService`;
  let res;
  try {
    res = await doFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/soap+xml; charset=utf-8',
        Authorization: `Basic ${Buffer.from(`${conn.user}:${conn.password}`).toString('base64')}`,
      },
      body: runReportEnvelope(report, params),
      signal: AbortSignal.timeout(conn.timeoutMs ?? 120_000),
    });
  } catch (error) {
    // Network error or timeout: retryable.
    throw new FusionError(`BIP ${report}: ${error.message}`, null, true);
  }
  const body = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new FusionError(
      `BIP ${report}: HTTP ${res.status} - Fusion rejected the user/password or the user has no BI access.`,
      res.status,
      false,
    );
  }
  const fault = soapFault(body);
  if (fault !== null || !res.ok) {
    // A SOAP fault will not fix itself; only 5xx without a fault and 429 are worth retrying.
    const retryable = fault === null && (res.status === 429 || res.status >= 500);
    throw new FusionError(`BIP ${report}: ${fault ?? `HTTP ${res.status}`}`, res.status, retryable);
  }
  const rows = parseRunReportResponse(body);
  return { body: rows, httpStatus: res.status, raw: `${rows.length} rows` };
}
