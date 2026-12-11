const { randomUUID } = require('crypto');
const logger = require('./logger');
const { httpRequestsTotal, httpRequestDuration, httpActiveRequests } = require('./metrics');

const SKIP = new Set(['/metrics', '/healthz']);
const ID_RE = /^[A-Za-z0-9._-]{1,64}$/; // reject untrusted junk in inbound header

function observe(req, res, next) {
  if (SKIP.has(req.path)) return next();

  const inbound = req.get('x-request-id');
  const correlationId = inbound && ID_RE.test(inbound) ? inbound : randomUUID();
  req.correlationId = correlationId;
  req.log = logger.child({ correlationId });
  res.setHeader('x-request-id', correlationId);

  const start = process.hrtime.bigint();
  httpActiveRequests.inc();

  res.on('finish', () => {
    httpActiveRequests.dec();
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    // req.route.path is the template (e.g. /api/users/:id). Unmatched => constant,
    // so 404 scans cannot explode label cardinality.
    const route = req.route ? (req.baseUrl || '') + req.route.path : 'unmatched';
    const labels = { method: req.method, route, status_code: String(res.statusCode) };
    httpRequestsTotal.inc(labels);
    httpRequestDuration.observe(labels, seconds);

    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    req.log[level](
      {
        method: req.method,
        route,
        path: req.path,
        status_code: res.statusCode,
        duration_ms: Math.round(seconds * 1000),
        err: res.locals.err,
      },
      'request completed'
    );
  });
  next();
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  res.locals.err = err; // logged with stack in the single "request completed" entry
  res.status(500).json({ error: 'internal_error', correlationId: req.correlationId });
}

module.exports = { observe, errorHandler };
