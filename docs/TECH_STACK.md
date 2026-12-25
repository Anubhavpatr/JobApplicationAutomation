# Tech stack

What the system is built with and why. For what it does and the rules it must follow, see
[spec.md](spec.md).

**Chosen** means the user decided it. **Proposed** means it is open to change during planning.
Versions were current on 2026-12-25.

## Overview

```
Dashboard (React) ----HTTP + WebSocket----+
                                          |
Browser extension ----HTTP + WebSocket----+--> Backend (Node) --> Postgres   (Docker)
                                                   |          --> Qdrant     (Docker)
                                                   |          --> AI provider (Claude, Gemini, Groq, custom)
                                                   +--> parallel workers --> Chrome --> application forms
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
| Job queue | Postgres row locking (`FOR UPDATE SKIP LOCKED`) | Proposed | Safe parallel claiming without adding Redis |
| Parallel work | Pool of concurrent workers, adjustable in the dashboard | Proposed | Each worker drives its own browser context. The work is mostly waiting on pages, so async workers suit it better than CPU threads |
| Resume reading | `unpdf` for PDF, `mammoth` for DOCX | Proposed | Both run locally |
| Resume PDF output | HTML printed to PDF by Chrome | Proposed | Reuses the browser the workers already need |

## Data

| Part | Choice | Status | Why |
| --- | --- | --- | --- |
| Main database | Postgres 17 in Docker | Chosen | Jobs, applications, questions, answers, settings |
| Vector database | Qdrant 1.21 in its own Docker container | Container chosen, product proposed | Cosine similarity over past questions, resume passages and jobs |
| Embeddings | `all-MiniLM-L6-v2` through `@huggingface/transformers` | Proposed | Runs locally and free, so it works the same with every AI provider |

Ports are bound to 127.0.0.1: backend 4100, Postgres 5544, Qdrant 6533. Postgres avoids 5433 because
another project on the development machine uses it.

## AI providers

The provider and model are switched from the dashboard (chosen by the user).

| Provider | Connection |
| --- | --- |
| Claude | Official SDK, `@anthropic-ai/sdk`. Proposed default model: `claude-opus-5-6`, which requires 30-day data retention |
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
| Extension | Chrome Manifest V3, bundled with esbuild | TypeScript chosen, the rest proposed | Manifest V3 is Chrome's current extension format |

## Job sources

Public job-board APIs from Greenhouse, Lever and Ashby (chosen). They need no key for listing jobs.

## Testing

| Part | Choice | Status |
| --- | --- | --- |
| Unit and integration tests | Vitest 5 | Proposed |
| End-to-end tests | Playwright against a local test form, never a real employer's form | Proposed |
| API checks | Postman CLI, already installed | Proposed |

## Considered and not chosen

- **Python/FastAPI and Java/Spring Boot:** offered; the user chose TypeScript.
- **pgvector:** simpler, but the user asked for a separate vector database container.
- **Redis or Kafka for the queue:** another service to run, and Postgres is enough at this scale.
- **LinkedIn and Indeed automation:** generally against their terms, and risks the user's accounts.
