# Coding standards

How code in this repository is written. For the technologies, see [TECH_STACK.md](TECH_STACK.md). For
product rules, see [spec.md](spec.md).

## 1. Abstract only when there are several of the same kind

Abstraction is how this system scales to more job boards and AI providers. Added too early, it guesses
at needs that never come.

- **One implementation: write it directly.** No interface, base class, factory or plugin system.
- **Two or more of the same kind: extract what they share.** They must exist in the code or be required
  by the approved `spec.md`. "We might need it later" does not count.
- **Same kind means same role and same reason to change.** Code that only looks alike stays separate.
- **Take the abstraction from the real cases.** It holds what they share; differences stay in each one.
- **Prefer an interface with separate implementations** over inheritance. Share behaviour through
  functions or composition.
- **Remove an abstraction that stops earning its place**, for example when one implementation is left.

Applied to this project:

| Part | Kinds today | Abstract? |
| --- | --- | --- |
| Job boards | Greenhouse, Lever, Ashby | Yes: one interface, one module each |
| AI providers | Claude, Gemini, Groq, custom | Yes: one interface. Gemini, Groq and custom share one OpenAI-compatible implementation |
| Queue | Kafka | No: used directly |
| Main database | Postgres | No: use it directly |
| Vector database | Qdrant | No: use it directly |
| Cache | Redis | No: use it directly |
| Resume PDF output | One layout | No: until a second layout is required |

**Test of a good abstraction:** adding another of the same kind means adding one module and registering
it, without editing the code that uses it.

## 2. Separation of concerns

Each module has one responsibility and one reason to change.

| Layer | Responsible for | Must not contain |
| --- | --- | --- |
| Routes and WebSocket handlers | Validating input, calling a service, shaping the response | Business rules, SQL |
| Services | Business rules, such as how an answer is chosen or when submission is allowed | HTTP details, SQL, page selectors |
| Data access | Reading and writing Postgres, Qdrant and Redis | Business rules |
| Integrations | Talking to job boards, AI providers and the browser | Decisions about what to do with the result |
| Workers | Claiming work, running steps in order, recovering from failure | The rules inside each step |
| Dashboard and extension | Showing state and collecting input | Rules the backend must enforce |

- Dependencies point one way: routes and workers call services; services call data access and integrations.
- Services do not import from routes or workers.
- Separate deciding from doing. Rules such as "may this be submitted?" are plain functions with no
  database, network or browser access, so they are easy to test.
- These layers are boundaries, not a file quota. A small feature does not need a file in every layer.

## 3. Folder structure

Folders show what the product does. A flat `src` directory full of files is not allowed.

- **Only the entry file sits directly in `src`**, such as `main.ts`. Everything else belongs in a folder.
- **Group by feature first, then by layer.** Everything about questions lives in `features/questions/`, not
  spread over global `routes/`, `services/` and `models/` folders.
- **Name files by feature and role:** `questions.routes.ts`, `questions.service.ts`, `questions.rules.ts`,
  `questions.repository.ts`.
- **Each implementation of a shared interface has its own folder**, beside the interface:
  `integrations/job-boards/greenhouse/`.
- **Features use each other only through their services**, never through another feature's repository or
  internal files.
- **Code moves to a shared folder only when two or more features use it.** Name shared folders for their
  purpose. Avoid catch-all names such as `utils`, `helpers` or `common`.
- **Unit tests sit beside the code they test.** Tests that cross features go in `tests/`.
- **Add folders when they have contents.** Split a folder when it is hard to scan, and avoid nesting that
  holds a single file without a reason.

These rules apply to every app and package: backend, dashboard, extension and shared packages.

## 4. Scalability

- Keep application state in Postgres, not in worker memory, so workers can be added or restarted safely.
- Make every step safe to repeat. Submission is the exception: it is never retried when the outcome is
  unclear.
- Put a limit on anything that grows: concurrency, batch size, retries, and results per page.
- Set a timeout on every external call. Retry only temporary failures, waiting longer each time.
- Measure before optimising.

## 5. Everyday code

- Name things for what they mean in the product: `application`, `question`, `answer`.
- Keep functions short enough to describe in one sentence without "and".
- Avoid `any`. Validate data from outside (requests, job boards, AI output) where it enters.
- Handle an error where something useful can be done about it. Never swallow one silently.
- Comments explain why, not what.
- Delete unused code instead of commenting it out.
- Add a dependency only when it saves more than it costs to maintain.

## 6. Tests

- Test behaviour, not internal structure.
- Every rule under "Rules that must hold" in `spec.md` has a test.
- All implementations of one interface pass the same shared tests.
- A bug fix comes with a test that fails without it.
- Tests never contact a real employer's form.

## 7. Traceability

Anyone looking into a problem must be able to follow a piece of work from start to result. This applies to **existing code as well
as new code**, wherever it is possible. What the product must offer is in `spec.md` (OBS-1 to OBS-6).

- **Carry the tracing number.** Each request, step, message and outgoing call takes it from its caller and passes it on. Only the
  start of new work creates one.
- **Log what matters:** the start and end of each step, changes of state, retries, refusals, automatic decisions and failures.
  Not every function call.
- **Log named fields, not sentences to search in:** tracing number, account ID, application ID, step, status, duration, and
  provider and model for AI calls.
- **Measure** every external call and every step: how many, how long, and how many failed. Never use IDs as measurement labels,
  because each new value takes up storage.
- **Never record personal data or secrets.** Log IDs, sizes and reasons instead of resumes, answers, emails, links or keys.
- **Use the shared logging and measuring modules.** No `console` in backend code, and no direct use of Loki or Prometheus
  in features.
- **Log an error once**, where it is handled, with its cause.
- **Existing code** is brought up to this standard when the shared modules are built. After that, code that is changed and does not
  yet meet it is corrected in the same change.
- **Where it is not possible**, such as in pure rule functions or before logging has started, the caller records it instead.
- **Test it** for each main flow: the tracing number reaches the end, and no personal data is recorded.

## Review checklist

- [ ] Does each new abstraction have at least two real or required cases?
- [ ] Does each module have one reason to change?
- [ ] Is every file in a feature or purpose folder, with only the entry file directly in `src`?
- [ ] Are business rules free of HTTP, SQL and browser code?
- [ ] Is outside data validated, and is every external call limited by a timeout?
- [ ] Can the work be followed by its tracing number, including in existing code that was changed?
- [ ] Are logs, measurements and messages free of personal data and secrets?
- [ ] Are the rules in `spec.md` still enforced and tested?
