# Observable App: Structured Logs, Prometheus Metrics, Symptom-Based Alerts

A Node.js/Express service instrumented with structured JSON logging (pino) and Prometheus metrics (prom-client). Prometheus, Alertmanager and Grafana run beside it in Docker Compose.

Contents: [1. Topology](#1-observability-topology-overview) | [2. Run Guide](#2-prerequisites--run-guide) | [3. AI Disclosure](#3-ai-disclosure--prompt-appendix) | [4. QA Summary](#4-qa-test-summary) | [5. Design Notes](#5-design-notes)

---

## 1. Observability Topology Overview

```mermaid
flowchart LR
    client([Client / curl / burst.sh])

    subgraph app["Web App: observable-app (Node + Express) :3000"]
        direction TB
        mw["Observability middleware<br/>correlation ID, timer, route template"]
        routes["/api/fast<br/>/api/slow<br/>/api/error<br/>/api/users/:id"]
        logger["pino logger<br/>JSON lines"]
        metrics["Metrics Exposer<br/>prom-client, GET /metrics"]
        hook["POST /internal/alert-webhook"]
        mw --> routes
        mw --> logger
        mw --> metrics
    end

    logs[("Log Aggregator<br/>container stdout<br/>docker compose logs")]
    prom["Prometheus :9090<br/>scrape every 5s<br/>evaluate alerts.yml"]
    am["Alertmanager :9093<br/>group + route"]
    graf["Grafana :3001<br/>RED dashboard"]

    client -->|HTTP| mw
    logger -->|"structured JSON"| logs
    prom -->|"GET /metrics"| metrics
    prom -->|"firing alerts"| am
    am -->|"webhook"| hook
    graf -->|"PromQL"| prom
```

ASCII version:

```
                    +--------------------------------------------+
 client ---HTTP---> | Web App (Express) :3000                    |
                    |  middleware: correlationId, timer, route   |
                    |      |                      |              |
                    |      v                      v              |
                    |  pino JSON logs        GET /metrics        |   <-- Metrics Exposer
                    +------|----------------------^---------------+
                           |                      | scrape every 5s
                           v                      |
              +---------------------+    +--------------------+
              | Log Aggregator      |    | Prometheus :9090   |
              | container stdout    |    | rules: alerts.yml  |
              | (docker logs)       |    +----|----------|----+
              +---------------------+         |          ^
                                   firing     v          | PromQL
                                   alerts  +--------------+   +--------------+
              POST /internal/alert-webhook | Alertmanager |   | Grafana :3001|
              <----------------------------| :9093        |   +--------------+
                                           +--------------+
```

The log aggregator here is the container's stdout stream, read with `docker compose logs`. There is no separate log shipping backend (for example Loki or ELK). Because the logs are single-line JSON, one could be added without code changes.

### Signal flow
| Stage | What happens | File |
|---|---|---|
| 1. Request | Middleware reuses or generates a correlation ID and starts a timer. | `app/src/middleware.js` |
| 2. Log | One JSON line per request: level, route, status, duration, `correlationId`. 5xx adds the stack trace. | `app/src/logger.js` |
| 3. Measure | Counter, histogram and active gauge are updated with the route template as the label. | `app/src/metrics.js` |
| 4. Scrape | Prometheus pulls `/metrics` every 5s and evaluates the rules. | `prometheus/prometheus.yml` |
| 5. Alert | A rule must stay true for 30s (PENDING, then FIRING). | `prometheus/alerts.yml` |
| 6. Notify | Alertmanager posts a webhook to the app, which logs it. | `alertmanager/alertmanager.yml` |
| 7. Visualize | Grafana charts rate, 5xx ratio and p50/p95/p99 latency. | `grafana/dashboards/red.json` |

### Alert lifecycle
```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> Pending: expression true
    Pending --> Inactive: false before 30s
    Pending --> Firing: true for 30s
    Firing --> Inactive: expression false (resolved)
```

---

## 2. Prerequisites & Run Guide

**Prerequisites:** Docker with Compose v2, `curl`. Optional: `jq` (pretty-print logs), a browser.
Ports used: 3000, 3001, 9090, 9093.

**1. Launch the stack**
```
docker compose up -d --build
```

**2. Check that all four containers are running**
```
docker compose ps
```

**3. Access the services**

| What | URL |
|---|---|
| Application | http://localhost:3000/api/fast |
| Raw metrics | http://localhost:3000/metrics |
| Prometheus UI | http://localhost:9090 |
| Scrape targets | http://localhost:9090/targets |
| Alert rules | http://localhost:9090/alerts |
| Alertmanager | http://localhost:9093 |
| Grafana (RED dashboard) | http://localhost:3001 |

Or from the terminal:
```
curl -i localhost:3000/api/fast
```
```
curl -s localhost:3000/metrics | head -40
```
```
curl -s localhost:9090/api/v1/targets | grep -o '"health":"[a-z]*"'
```

**4. Watch structured logs**
```
docker compose logs -f app --no-log-prefix
```

**5. Trigger the synthetic error load** (keep http://localhost:9090/alerts open in the browser)
```
scripts/burst.sh error 90
```
Expected: `HighErrorRate` goes Inactive, then Pending (about 10s), then Firing (about 35s).

**6. Trigger the latency alert (optional)**
```
scripts/burst.sh slow 90
```
Expected: `HighLatency` goes Pending, then Firing (about 50s).

**7. Confirm alert delivery**
```
docker compose logs app --no-log-prefix | grep 'alert notification'
```

**8. Stop**
```
docker compose down
```

---

## 3. AI Disclosure & Prompt Appendix

### AI tool
Kiro (Kiro IDE agent). The underlying model was selected automatically by Kiro ("Auto") and the specific model is not reported to me, so it is not named here. It generated the app code, the Prometheus, Alertmanager and Grafana configuration, the load script, and drafts of this README and the demo script. I ran the stack and the tests.

### Prompts submitted
The assignment text, including the Step 1 sample prompt, was pasted as the first prompt. The Step 1 sample prompt:

```
Act as a senior Site Reliability Engineer (SRE) and observability architect. I need to instrument a web application with structured logging, Prometheus metrics, and automated alerting.

The project must include:

Web Service (Node.js/Express, Python FastAPI, or Go):
   - Structured JSON Logging (using Winston, Pino, Loguru, or Zap):
     * Logs must include timestamp, level, method, path, status, and a unique correlation/request ID.
   - Prometheus Metrics (/metrics endpoint):
     * HTTP request counter (total requests partitioned by method, route, status code).
     * HTTP request duration histogram (latency percentiles: p50, p95, p99).
     * Active requests gauge.
   - Endpoints:
     * GET /api/fast: Returns 200 OK immediately.
     * GET /api/slow: Simulates high latency (e.g., 800ms sleep).
     * GET /api/error: Simulates intermittent 500 Internal Server Errors to test alert triggers.

Monitoring & Alerting Infrastructure (Docker Compose):
   - Prometheus instance configured to scrape the web app's /metrics endpoint every 5s.
   - An alerting rule file (alerts.yml) defining an alert (e.g., 'HighErrorRate' if 5xx errors exceed 5% of traffic over 1 minute, or 'HighLatency' if p95 latency > 500ms).
   - Grafana (optional, with a simple dashboard visualizing the RED metrics) or Alertmanager.

Provide the application code, logger middleware, Prometheus scrape config, alerting rule YAML, and docker-compose.yml setup.
```

Follow-up prompts, in order:
1. A request for a copy-and-paste video walkthrough script following the 0:00-1:30, 1:30-3:00, 3:00-5:15 and 5:15-6:30 outline.
2. "rewrite it to make it clearer and each individual command for easy copy and paste"
3. "in the read me can you make a cleaner nicer telemetry architecture"
4. A request to restructure this README to the GitHub README requirements (topology, run guide, AI disclosure, QA summary).

### What the AI produced correctly (verified by running it)
- JSON logs with ISO-8601 `timestamp`, `INFO/WARN/ERROR` level, `correlationId`, `method`, `route`, `status_code`, `duration_ms`, and the error stack on 5xx.
- Metric labels limited to `method`, `route` (template), `status_code`.
- A latency histogram with buckets around the 500ms threshold.
- Symptom-based alerts with a `for` window and a minimum-traffic guard.

### Telemetry flaws found and patched
**Fill this section in from your own audit of your first AI output before submitting.** Do not list issues you did not observe.

| Audit item | What the first AI draft did | Patch you made |
|---|---|---|
| Structured JSON vs raw text | _your observation_ | _your fix_ |
| High-cardinality labels | _your observation_ | _your fix_ |
| Histogram vs average / bucket choice | _your observation_ | _your fix_ |
| Symptom vs noise alerting | _your observation_ | _your fix_ |

Controls in the final code that guard against the common failures:
- **High cardinality:** the `route` label uses `req.route.path`, and unmatched URLs use the constant `unmatched`. Verified: `/api/users/12345` and `/api/users/99999` both record as `/api/users/:id`.
- **Unstructured logs:** no `console.*` calls; all output goes through pino.
- **Averages:** latency is a histogram, and p50/p95/p99 come from `histogram_quantile`.
- **Noisy alerts:** no CPU alert; rate alerts require sustained 30s and more than 0.2 req/s.

---

## 4. QA Test Summary

Run locally with Docker Desktop on macOS. All steps were executed against this repo's stack.

### 1. Structured logging and context
- [x] `/api/fast`, `/api/slow` and `/api/error` invoked; stdout inspected.
- [x] Every line is valid JSON with `timestamp`, `level`, `route`, `status_code`, `correlationId`.
- [x] `/api/error?fail=1` logs `"level":"ERROR"` with the full `err.stack`.
- [x] A custom `x-request-id: abc-123` appears in the log line and in the 500 response body.

### 2. Metrics exposure and scrape health
- [x] `/metrics` returns `# HELP` / `# TYPE` lines, the counter, the histogram and the gauge.
- [x] Prometheus `/targets` shows `observable-app` as UP.
- [x] Route labels verified bounded (`/api/users/:id`, `unmatched`).

### 3. Alert lifecycle (negative test)
| Alert | Load | Inactive to Pending | Pending to Firing | Delivered |
|---|---|---|---|---|
| `HighErrorRate` | `scripts/burst.sh mixed 75` | about 12s | about 36s | Yes, webhook logged `alert notification received` (severity critical) |
| `HighLatency` | `scripts/burst.sh slow 70` | about 12s | about 48s | Alert fired in Prometheus; webhook delivery not separately checked |

- [x] Alert moved Inactive, then Pending, then Firing in the Prometheus API.
- [ ] Demonstrate the same transition in the Prometheus `/alerts` browser page during the recording.

### 4. Browser console and dashboard health
- [ ] DevTools Network tab: 200 for `/api/fast`, 500 for `/api/error?fail=1` (to be shown in the recording).
- [ ] Grafana "RED Metrics" dashboard shows the spikes without panel errors (to be shown in the recording).

---

## 5. Design Notes
- **Logs** (`app/src/logger.js`, `middleware.js`): an inbound `x-request-id` is reused if it matches `^[A-Za-z0-9._-]{1,64}$`, otherwise a UUID is generated. The ID is echoed in the response header and the 500 body. `/metrics` and `/healthz` are not logged, to keep scrape noise out.
- **Metrics** (`app/src/metrics.js`): `http_requests_total`, `http_request_duration_seconds` (buckets 5ms to 5s), `http_active_requests`, plus default Node process metrics.
- **Alerts** (`prometheus/alerts.yml`): `HighErrorRate` (5xx over 5% for 30s), `HighLatency` (p95 over 500ms for 30s), `AppDown` (target down for 30s, kept because a dead scrape target blinds every other alert).
- **Extras:** `/api/users/:id` exists only to demonstrate route-template labeling. `/api/error` fails 50% of the time by default; `?fail=1` or `?fail=0` forces the outcome.
- **Demo:** the recording script is in `DEMO_SCRIPT.md`.
