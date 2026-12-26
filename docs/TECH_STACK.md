# Tech stack

What the system is built with and why. For what it does and the rules it must follow, see
[spec.md](spec.md).

**Chosen** means the user decided it. **Proposed** means it is open to change during planning.
Versions were current on 2026-12-25, and those of the [Auth change](changes/auth/intent.md) on 2026-12-26.

## Overview

```
Dashboard (React) ----HTTP + WebSocket----+
                                          |
Browser extension ----HTTP + WebSocket----+--> Backend (Node) --> Postgres   (Docker)
                                                   |          --> Qdrant     (Docker)
                                                   |          --> Redis      (Docker)
                                                   |          --> AI provider (Claude, Gemini, Groq, custom)
                                                   |          --> Stripe, email server
                                                   +--> parallel workers --> Chrome --> application forms

AI and form work:   Postgres outbox --> publisher --> Kafka --> workers --> AI provider, Chrome
Monitoring:         logs         --> Loki       --+--> Grafana
                    measurements --> Prometheus --+
```

## Languages and runtime

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Language | TypeScript 7 | Chosen | One language and shared types across backend, dashboard and extension |
| Runtime | Node.js 22 or newer | Chosen | 24.11 is installed on the development machine |
| Repository | npm workspaces | Proposed | Comes with npm, so there is no extra tool to install |

## Backend

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| HTTP server | Fastify 5 | Proposed | Small, typed, with official WebSocket, upload and static-file plugins |
| Live updates | WebSocket (`@fastify/websocket`) | Chosen | Pushes new questions and status changes to the dashboard and extension |
| Validation | Zod 4 | Proposed | Checks API input and AI output with the same schemas |
| Job queue | Postgres row locking (`FOR UPDATE SKIP LOCKED`) | Proposed | Safe parallel claiming, stored with the application records so a crash loses nothing. Used for submitting. All other slow work goes through Kafka |
| Parallel work | Pool of concurrent workers, adjustable in the dashboard | Proposed | Each worker drives its own browser context. The work is mostly waiting on pages, so async workers suit it better than CPU threads |
| Queue for AI and form work | Kafka 4.4 in Docker, one server without ZooKeeper | Kafka chosen, version proposed | Absorbs spikes, and AI workers can be added without changing code |
| Reliable hand-over | Transactional outbox in Postgres | Chosen | A change and its message are saved together, with no network call inside the transaction |
| Kafka client | `@confluentinc/kafka-javascript` 1.11 | Proposed | Maintained. The better-known `kafkajs` has had no release since 2023 |
| Resume reading | `unpdf` for PDF, `mammoth` for DOCX | Proposed | Both run locally |
| Resume PDF output | HTML printed to PDF by Chrome | Proposed | Reuses the browser the workers already need |

## Data

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Main database | Postgres 17 in Docker | Chosen | Jobs, applications, questions, answers, settings |
| Vector database | Qdrant 1.21 in its own Docker container | Container chosen, product proposed | Cosine similarity over past questions, resume passages and jobs |
| AI answer cache | Redis 8 in Docker, with the `redis` client | Redis chosen | Fast, expires old answers by itself, and has a memory limit |
| Semantic cache | Qdrant plus the local embeddings below, answers kept in Redis | Semantic caching chosen, product proposed | Uses what is already running. Finding a match costs no AI tokens |
| Embeddings | `all-MiniLM-L6-v2` through `@huggingface/transformers` | Proposed | Runs locally and free, so it works the same with every AI provider |
| Place names | GeoNames data, stored in the repository | Chosen | Covers every country without a paid service. Its CC BY 4.0 licence asks for credit, given beside the data |

Ports are bound to 127.0.0.1: backend 4100, Postgres 5544, Qdrant 6533, Redis 6479. Postgres avoids 5433 because
another project on the development machine uses it.

## Accounts, email and payment

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Password hashing | Argon2id, through `argon2` 0.45 | Hashing chosen, product proposed | Slow and memory-hard by design, so stolen hashes are hard to guess |
| Sessions | Random token in a secure cookie, its hash in Postgres | Proposed | Can be ended at once, which signed tokens cannot |
| Authenticator codes | `otplib` 13 | Authenticator app chosen, library proposed | Works with every common authenticator app |
| Cookies | `@fastify/cookie` 11 | Proposed | Reads and sets the session cookie |
| Picture for the authenticator app | `qrcode` 1.5 | Proposed | Drawn in the browser, so the secret goes nowhere else |
| Rate limiting | `@fastify/rate-limit` 11 for requests, Postgres for sign-in attempts | Proposed | Sign-in limits must hold when Redis is empty |
| Custom AI addresses | `undici` 8 | Proposed | Checks where an address really leads at the moment of connecting |
| Email | SMTP and secure SMTP, through `nodemailer` 11 | SMTP chosen, library proposed | Works with any mail provider |
| Payment | Stripe's own payment page, through `stripe` 23 | Stripe chosen, the rest proposed | Card details never reach the backend. It includes Google Pay |

## Traceability and monitoring

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Measurements | Prometheus 3 in Docker, with `@prometheus-io/client` 0.16 | Prometheus chosen, client proposed | It collects them from the backend and workers at regular intervals. The client is the successor of `prom-client`, by the same team |
| Log storage | Loki 3 in Docker | Chosen | Searches logs beside the measurements |
| Writing logs | `pino` 10 with `pino-loki` 3 | Proposed | Fastify already logs with Pino. It sends in the background, both with `npm start` and in Docker |
| Dashboards and alerts | Grafana 13 in Docker | Chosen | Shows Prometheus and Loki together. Set up from files in the repository |

Ports, also bound to 127.0.0.1: Kafka 9192, Grafana 3300, Prometheus 9190, Loki 3110, and the backend's measurements 4101.

## AI providers

The best available provider is used, and the user can choose another one in the dashboard. The admin orders the models and sets their
prices. The starting list was taken from the providers' price pages on 2026-12-26.

| Provider | Connection |
| --- | --- |
| Claude | Official SDK, `@anthropic-ai/sdk`. Its strongest model in the starting list, `claude-opus-5-6`, requires 30-day data retention |
| Gemini | Its OpenAI-compatible endpoint |
| Groq | Its OpenAI-compatible endpoint |
| Custom | Any OpenAI-compatible base URL |

Models are listed live from the provider, because model names change often. All AI output is requested
as JSON and validated before use.

## Browser automation

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Driver | `playwright-core` 1.66 | Proposed | Uses the installed Chrome; downloads Chromium only if there is none |
| Form filling | One shared form module | Proposed | Workers and the extension run the same code, so a form behaves the same in both |

## Front ends

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Dashboard | React 19 with Vite 8 | React chosen, Vite proposed | Served by the backend, so there is one address to open |
| Server data | TanStack Query 5 | Chosen | Loads, caches and refreshes backend data. WebSocket messages tell it what to reload |
| Styling | Tailwind CSS 4, through its Vite plugin | Chosen | Styles sit beside the markup, with shared colours defined once |
| Icons | `lucide-react` | Chosen | One consistent icon set. Icons always come with a text label |
| Validation and forms | Zod 4 | Chosen | The same schemas check forms and backend requests, so the rules cannot differ. No separate form library is needed |
| Extension | Chrome Manifest V3, bundled with Vite | TypeScript chosen, the rest proposed | Manifest V3 is Chrome's current extension format. It uses the same React, TanStack Query, Tailwind, icons and Zod as the dashboard, and Tailwind already runs through Vite |

## Job sources

Public job-board APIs from Greenhouse, Lever and Ashby (chosen). They need no key for listing jobs.

## Testing

| Part | Choice | Status |
| --- | --- | --- |
| Unit and integration tests | Vitest 5 | Proposed |
| End-to-end tests | Playwright against a local test form, never a real employer's form | Proposed |
| API checks | Postman CLI, already installed | Proposed |

## Running and checking

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Containers | Docker Compose, one image for backend and dashboard on `node:24-bookworm-slim` | Docker chosen, the rest proposed | Debian rather than Alpine, because the embedding library needs glibc |
| CI | GitHub Actions | Chosen | Runs where the repository is hosted |
| Secret scanning | gitleaks 8.30.1, pinned image | Chosen | Checks the whole Git history without an account or licence key |

## Considered and not chosen

- **Python/FastAPI and Java/Spring Boot:** offered; the user chose TypeScript.
- **pgvector:** simpler, but the user asked for a separate vector database container.
- **Redis for the queue:** it is used as a cache that may be emptied at any time, while the queue must never lose work.
- **Kafka for the MVP:** Postgres was enough for one user. The user chose Kafka for the Auth change, where several users can cause
  spikes of AI work. Postgres stays the record.
- **A separate semantic cache product, such as GPTCache or Redis vector search:** Qdrant already does this.
- **LinkedIn and Indeed automation:** generally against their terms, and risks the user's accounts.
