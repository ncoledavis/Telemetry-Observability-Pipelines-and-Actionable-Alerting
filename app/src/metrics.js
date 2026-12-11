const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

// Labels are bounded: method (few), route (route TEMPLATE, never the raw URL), status_code (few).
// No user IDs, IPs, timestamps, or correlation IDs.
const labelNames = ['method', 'route', 'status_code'];

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests by method, route template and status code',
  labelNames,
  registers: [register],
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames,
  buckets: [0.005, 0.025, 0.05, 0.1, 0.25, 0.5, 0.75, 1, 2, 5],
  registers: [register],
});

const httpActiveRequests = new client.Gauge({
  name: 'http_active_requests',
  help: 'In-flight HTTP requests',
  registers: [register],
});

module.exports = { register, httpRequestsTotal, httpRequestDuration, httpActiveRequests };
