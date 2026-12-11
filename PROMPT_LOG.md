# AI Prompt Log

## Prompt 1 (initial draft)
Assignment prompt, adapted: Act as a senior SRE... Node.js/Express with structured JSON logging (timestamp, level, method, path, status, correlation ID), Prometheus `/metrics` (request counter, duration histogram, active gauge), endpoints `/api/fast`, `/api/slow`, `/api/error`, Prometheus scraping every 5s, `alerts.yml` (HighErrorRate, HighLatency), Alertmanager and Grafana in Docker Compose.

## Prompt 2 (audit and correction)
Audit checklist applied: JSON vs raw text, high-cardinality labels, histograms vs averages, symptom-based alerts. See the README audit table.

## Notes

