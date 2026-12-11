const express = require('express');
const logger = require('./logger');
const { register } = require('./metrics');
const { observe, errorHandler } = require('./middleware');

const app = express();
app.use(express.json());
app.use(observe);

const ERROR_RATE = Number(process.env.ERROR_RATE ?? 0.5); // probability /api/error fails
const SLOW_MS = Number(process.env.SLOW_MS ?? 800);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.get('/api/fast', (req, res) => res.status(200).json({ ok: true }));

app.get('/api/slow', async (req, res) => {
  await sleep(SLOW_MS);
  res.status(200).json({ ok: true, delayed_ms: SLOW_MS });
});

// Intermittent 500s. ?fail=1 forces a failure, ?fail=0 forces success (deterministic tests).
app.get('/api/error', (req, res, next) => {
  const force = req.query.fail;
  const fail = force === '1' ? true : force === '0' ? false : Math.random() < ERROR_RATE;
  if (fail) return next(new Error('Simulated downstream failure'));
  res.status(200).json({ ok: true });
});

// Parameterized route: metric label is "/api/users/:id", never the raw id.
app.get('/api/users/:id', (req, res) => res.json({ id: req.params.id }));

app.get('/healthz', (req, res) => res.send('ok'));

app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// Alertmanager webhook receiver: proves alert delivery by writing a structured log line.
app.post('/internal/alert-webhook', (req, res) => {
  for (const a of (req.body && req.body.alerts) || []) {
    req.log.warn(
      {
        alertname: a.labels && a.labels.alertname,
        alert_status: a.status,
        severity: a.labels && a.labels.severity,
        summary: a.annotations && a.annotations.summary,
      },
      'alert notification received'
    );
  }
  res.sendStatus(204);
});

app.use(errorHandler);

const port = Number(process.env.PORT || 3000);
app.listen(port, () => logger.info({ port }, 'server started'));
