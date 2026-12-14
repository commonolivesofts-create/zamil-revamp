/**
 * Credentialed CORS for an explicitly allowlisted set of origins and one route's methods/headers.
 * The API's Origin check remains responsible for authorizing unsafe requests.
 */
export function createCredentialedCors({ allowedOrigins, methods, headers = [] }) {
  const origins = new Set(allowedOrigins);
  const allowedMethods = new Set(methods.map((method) => method.toUpperCase()));
  const allowedHeaders = new Set(headers.map((header) => header.toLowerCase()));

  return function credentialedCors(req, res, next) {
    res.vary('Origin');
    const origin = req.get('Origin');
    if (!origin || !origins.has(origin)) return next();

    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');
    if (req.method !== 'OPTIONS') return next();

    res.vary('Access-Control-Request-Method');
    res.vary('Access-Control-Request-Headers');
    const requestedMethod = req.get('Access-Control-Request-Method')?.toUpperCase();
    const requestedHeaders = (req.get('Access-Control-Request-Headers') ?? '')
      .split(',')
      .map((header) => header.trim().toLowerCase())
      .filter(Boolean);

    if (
      !allowedMethods.has(requestedMethod) ||
      requestedHeaders.some((header) => !allowedHeaders.has(header))
    ) {
      res.removeHeader('Access-Control-Allow-Origin');
      res.removeHeader('Access-Control-Allow-Credentials');
      return res.status(403).end();
    }

    res.set('Access-Control-Allow-Methods', [...allowedMethods].join(', '));
    if (allowedHeaders.size) {
      res.set('Access-Control-Allow-Headers', [...allowedHeaders].join(', '));
    }
    return res.status(204).end();
  };
}
