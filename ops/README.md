# WC 2030 Morocco engineering guide

Run commands from the repository root. The normal app still starts with `./run.sh` and uses its existing accounts, matches and bookings on port 8080. Payments remain simulated. This project is independent of tournament organizers.

## Local verification

Use JDK 21, Maven, Node 25.6.1 or a compatible version, npm, Docker with Compose, PostgreSQL client tools matching the local server, and k6. On this Mac start Docker Desktop and install k6 with `brew install k6` if needed. Initialize the regular app once. The [Atlas setup](../backend/atlas/README.md) uses Python 3.12, the local model and Poppler. The first run requires downloads of packages, containers and Chromium. On fresh Linux runners install Chromium's system dependencies as shown in the [workflow](../.github/workflows/ci.yml).

Leave ports 18080, 18081, 13000 and 19090 free. Stop an existing development stack with `./ops/stack.sh down`. The regular app can stay open.

```sh
./ops/check.sh
```

| Stage | What must pass |
| --- | --- |
| Website | TypeScript, asset retries and caching, multilingual Atlas, seat finder, all six layouts, routes, section selection, visibility comparisons, archived seat fixtures and both production builds |
| JUnit and Mockito | Invalid selections, payment replay, conflict handling, parallel request limiting and retry headers |
| Testcontainers | Fresh PostgreSQL 17, migration, capacity and closure checks, 24 simultaneous claims, Actuator, OpenAPI, role and CSRF boundaries |
| Spring integration | Google login with test keys, signup codes, authorization, ticket transfers, simulated payment retries and refunds, admission, support, 24 pricing zones, legacy import and 13 grounded-answer checks plus PDF indexing, forecasting and risk tests |
| Playwright | Chromium with the CPU renderer, draw and lighting controls, mobile Atlas to seat walkthrough, customer checkout across decline and approval, administrator Swagger UI |
| Stress checks | 40 signed-in buyers race for one seat. One must succeed and the other 39 must receive conflicts. Each of 64 sockets must receive exactly one stock event on hold and another on release. |
| k6 | 24 virtual users read the catalog and stock for 12 seconds. Require over 240 requests, correct responses, no HTTP failures and p95 under 1.5 seconds. |
| Recovery and monitoring | Restore to a new database and compare contents. Start an isolated Compose stack, check readiness, authenticated scrapes, alert rules, dashboards and log delivery, then remove its temporary volumes. |

The Google tests run separately in `backend/verify.sh` after the Testcontainers stage. QA uses port 18080, a generated `tifo_qa_*` database and local mail files under `backend/.data/qa.*`. The suite raises only that server's per-minute limits because it runs many users through one address. These are bounded tests on one machine. They do not determine maximum production capacity. Playwright saves failure screenshots in `qa/test-results`.

For a quicker pass, run `(cd backend && mvn test)` or `(cd backend && TIFO_CONTAINERS=1 mvn test)`. The complete suite builds `backend/target/tifo-1.0.0.jar` and a SHA-256 file. GitHub Actions runs the checks for pull requests, main pushes and manual dispatch. Main pushes also deliver the verified JAR and checksum as a seven-day workflow artifact. The pipeline has read-only repository permissions. It never deploys to a public server or uses local credentials.

## Development stack

Inspect the saved [Grafana overview](../renders/phase-5/overview.png) and [API dashboard](../renders/phase-5/api.png) from the local recovery exercise. The gap shows the controlled outage of the development app.

```sh
./ops/stack.sh up
./ops/stack.sh ps
./ops/stack.sh check
./ops/stack.sh logs
./ops/stack.sh down
```

The first command builds the actual Spring JAR on the host, then runs it with PostgreSQL, Prometheus, Grafana, Loki and Fluent Bit. Use `TIFO_USE_JAR=1 ./ops/stack.sh up` to use an already tested JAR. The app, database, log offsets and monitoring history use separate named volumes. Normal shutdown preserves them. Keep the generated `ops/.env` private and retain it with this development database. Regenerating it alone does not rotate the database or Grafana passwords.

| Address | Access |
| --- | --- |
| [Development app](http://127.0.0.1:18081) | Use `admin@tifo.test` with `ADMIN_PASSWORD` from `ops/.env`. |
| [Overview](http://127.0.0.1:13000/d/wc2030) and [API diagnostics](http://127.0.0.1:13000/d/wc2030-api) | Grafana user `admin` with `GRAFANA_PASSWORD` from that file. |
| [Local alerts](http://127.0.0.1:19090/alerts) | Prometheus checks availability, readiness and server failures. Alerts stay local. |

Published ports bind to loopback. Prometheus has no additional login, so use the stack only on a trusted development machine. The dashboards observe the **Compose app on 18081**. The native app on 8080 has its own data. The lightweight Java container uses built-in Atlas fallback answers without the native Python encoder, local email previews and no external Google or SMTP credentials. Use the native launcher for the full multilingual encoder and PDF import. To read a test message in the development app, inspect `/app/.data/mail` with `docker compose -p stad-dev --env-file ops/.env exec app sh`.

### Signals and diagnostics

- `/actuator/health/liveness` and `/actuator/health/readiness` expose status only. Readiness includes the database. Administrator sessions can open `/actuator/metrics`, `/actuator/prometheus`, `/swagger-ui/index.html` and `/v3/api-docs`. Use the same hostname for sign-in and documentation so the session cookie is available.
- The Compose scraper uses a generated bearer token only for the Prometheus endpoint. On native runs this option is disabled unless `TIFO_METRICS_TOKEN` contains at least 32 characters. No scraper token grants customer or staff access.
- The API logs method, route template, status, duration and readiness transitions. Warnings and errors use severity and component names. Only these selected fields go to Loki. Request bodies, raw URLs, credentials and stack traces stay out of the collector. Detailed exception diagnostics remain in the local process console.
- Find recent entries in Grafana Explore with the Loki query `{job="tifo"}`. Allow several scrapes for rates and percentiles. Prometheus keeps up to seven days or 256 MB of metrics. Loki has seven-day retention. Native rolling files live under `backend/.data/logs`.

## Performance and limits

V11 stores per-section capacities and refreshes them on changes to the seat layout. Sales, venue closures and individual overrides are applied live. Group claims read prices and availability in one query and batch ticket inserts inside the existing transaction. Database uniqueness enforces a single active claim. Indexes support holds, message threads, cases, unread notices and mail delivery.

The browser reuses one expanded layout, loads a roof without unrelated exterior meshes on direct previews, and skips sections outside the camera before projecting individual chairs. Mutable availability is always fetched separately. Spring compresses text responses, marks fingerprinted bundles immutable, and caches venue and advertising files for five minutes. Incremental builds clear stale generated bundles.

API limits use a bounded in-memory Caffeine cache per Spring process, direct client address and minute. Defaults are 1,800 reads and 300 writes. Set `TIFO_LIMITS_READ` and `TIFO_LIMITS_WRITE` to positive integers to tune them. Clients receive HTTP 429 with `Retry-After`. Forwarded addresses are ignored. A shared proxy may group users together, and multiple replicas would need shared limiting and WebSocket infrastructure.

## Native database backup and recovery

`./run.sh` checks for a verified snapshot before starting a populated local database's app each UTC day. This runs on startup. For an always-on machine, schedule `./ops/backup.sh tifo --daily` under the project owner with the PostgreSQL tools in PATH. A manual snapshot is always available with the first command below.

```sh
file=$(./ops/backup.sh)
./ops/restore.sh "$file" tifo_restore_review
```

- The scripts connect only to the native PostgreSQL instance on 127.0.0.1 port 55432. They use the credentials from `backend/.data/local.env`. The independent Compose volumes are outside this backup.
- Dumps and SHA-256 files live under `backend/.data/backups`. Both are private, excluded from Git and retained until the owner removes them. They contain sensitive account and booking data. Use encrypted storage for a second copy. A checksum detects corruption but cannot establish trust in an unknown archive.
- Restore only trusted files with matching checksums. The target must be a **new** database whose name starts with `tifo_restore_`. Restore uses a single transaction and never overwrites the original. Install the same extensions, including pgvector if present in the source.
- Inspect counts and verify ticket ownership, bookings, sales, migrations and receipts before considering a cutover. Keep the restored copy isolated from real mail delivery. If recovery is needed, stop writers, preserve the original and its latest backup, reconcile recent transactions, then point a separate launcher at the verified copy. The tools leave this decision to the operator.
