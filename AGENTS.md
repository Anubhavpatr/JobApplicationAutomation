# AGENTS.md

Guidance for AI agents working in this repository. Details live in `docs/`; read them there instead of
copying them here.

## The project

A single-user, locally run system that finds jobs, tailors a truthful resume to each one, fills in the
application form, and submits after the user approves.

## Where to look

| Question | Read |
| --- | --- |
| What does the whole product do, and which rules must hold? | [docs/spec.md](docs/spec.md) (draft) |
| What is the MVP, the part we are planning now? | [docs/changes/mvp/intent.md](docs/changes/mvp/intent.md) |
| Which technologies, and why? | [docs/TECH_STACK.md](docs/TECH_STACK.md) |
| How should code be written? | [docs/STANDARDS.md](docs/STANDARDS.md) |
| What is done, and what is next? | [docs/STATUS.md](docs/STATUS.md) |

`docs/` holds what is shared across the entire product. Each change delivers part of the product and has
its own folder, `docs/changes/<change>/`, starting with an `intent.md`.

## How we work

We follow an AI-native software development lifecycle, one stage at a time.
**Current stage: plan.**

- **Do not write or change code until the user explicitly asks for it.** This includes scaffolding,
  configuration, tests and installing dependencies. A described feature is not a request to build it.
- During planning, only edit the documents the user asks for.
- The user decides when to move to the next stage. Update the current stage above when they do.
- If a decision belongs to the user or a request is ambiguous, ask.
- If a request conflicts with `spec.md` or the change's `intent.md`, say so before going ahead.
- `TECH_STACK.md` marks choices as chosen or proposed. Do not treat a proposed one as settled.

## Always

- Read `spec.md` before designing or changing behaviour. Its "Rules that must hold" section is binding,
  especially on approval before submission, truthful resumes, and never submitting twice.
- Never submit an application to a real employer, or upload a file to one, while developing or testing.
- Never read `.env`. Never commit secrets, resumes or other personal data.
- Ask before pushing to a remote.
- Keep each fact in one document and link to it.
