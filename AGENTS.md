# AGENTS.md

Guidance for AI agents working in this repository. Details live in `docs/`; read them there instead of
copying them here.

## The project

A locally run system that finds jobs, tailors a truthful resume to each one, fills in the application form, and submits
after the user approves. An admin invites the users, and each user's data is their own.

## Where to look

| Question | Read |
| --- | --- |
| What does the whole product do, and which rules must hold? | [docs/spec.md](docs/spec.md) (draft) |
| What is the MVP, and how was it built? | [intent.md](docs/changes/mvp/intent.md) and [plan.md](docs/changes/mvp/plan.md) in `docs/changes/mvp/` |
| What is Auth, the current change, and how is it built? | [intent.md](docs/changes/auth/intent.md) and [plan.md](docs/changes/auth/plan.md) in `docs/changes/auth/` |
| Which technologies, and why? | [docs/TECH_STACK.md](docs/TECH_STACK.md) |
| How should code be written? | [docs/STANDARDS.md](docs/STANDARDS.md) |
| What is done, and what is next? | [docs/STATUS.md](docs/STATUS.md) |

`docs/` holds what is shared across the entire product. Each change delivers part of the product and has
its own folder, `docs/changes/<change>/`, with an `intent.md` (why and what) and a `plan.md` (how).

The MVP is the basic version. Each later feature gets its own branch and its own change folder. If it alters
what the product does, `docs/spec.md` is updated in the same branch. New ideas without an `intent.md` go into
`docs/STATUS.md`, one line each, and not into the specification.

## How we work

We follow an AI-native software development lifecycle, one stage at a time.
**Current stage: deploy** (Auth, on the branch `auth`).

- **Build only what the approved `plan.md` covers, in its order,** and stop for the user's review where it says.
- **For anything else, do not write code until the user explicitly asks.** That includes scaffolding,
  configuration, tests and installing dependencies. A described feature is not a request to build it.
- While planning a change, only edit the documents the user asks for.
- The user decides when to move to the next stage. Update the current stage above when they do.
- At Deploy, after the review fixes and before the merge, follow [docs/IMPROVE.md](docs/IMPROVE.md).
- If a decision belongs to the user or a request is ambiguous, ask.
- If a request conflicts with `spec.md` or the change's `intent.md`, say so before going ahead.
- `TECH_STACK.md` marks choices as chosen or proposed. Do not treat a proposed one as settled.

## Always

- Read `spec.md` before designing or changing behaviour. Its "Rules that must hold" section is binding,
  especially on approval before submission, truthful resumes, and never submitting twice.
- Never submit an application to a real employer, or upload a file to one, while developing or testing.
- Never read `.env`. Never commit secrets, resumes or other personal data.
- Ask before pushing to a remote.
- Before calling a part done, start it once the way the user will: `npm test` as a whole, and every container it adds.
  Use the defaults we ship and the smallest setup, such as one AI key and no mail server. Values made up for a test hide problems there.
- Run `npm run test:volume` on GitHub (`gh workflow run ci.yml --ref <branch>`), not on this computer, which has too little memory for it.
- Keep each fact in one document and link to it.
