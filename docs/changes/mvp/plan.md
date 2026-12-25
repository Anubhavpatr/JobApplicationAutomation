# MVP technical plan

**Status: draft, awaiting your review. No code is written until you say to start.**

This plan covers how the MVP is designed and the order it is built in. It relies on these documents:

- `docs/changes/mvp/intent.md`: what the MVP must achieve
- `docs/spec.md`: exact behaviour and binding rules (IDs such as SUB-2 refer to it)
- `docs/STANDARDS.md`: layers, abstraction and folder structure
- `docs/TECH_STACK.md`: technologies

## 1. Please confirm

- **Scope.** The MVP/later split I suggested is unconfirmed, so this plan follows `intent.md`, which includes
  auto-submit and bulk actions. They come late, in step 9, so they can be dropped without rework.
- **Auto-submit and unseen resumes.** Assumed: auto-submit sends only your master resume. A tailored resume
  always waits for review.
- **Limits.** Assumed: 3 applications per company, and an adjustable daily limit starting at 25. The daily
  limit is not in the spec yet.
- **Cover letters.** Assumed: a required one is drafted by the AI and always reviewed.
- **Target jobs.** I need your job titles, locations and countries before step 4 to choose starting companies.
- **Draft code.** About 1,300 lines from my early start sit in flat `src` folders. Assumed: use them as
  reference, move what fits into the structure below, and delete the rest.
- **Proposed technologies.** Starting the build accepts the items marked "proposed" in `TECH_STACK.md`.

## 2. Folder structure

Code is grouped by feature first, then by layer inside the feature. Only the entry file sits directly in `src`.

```
apps/
  server/
    src/
      main.ts                     starts the backend
      app/                        HTTP server, WebSocket hub, request guard, wiring
      config/                     environment, paths, encryption
      database/
        postgres/                 connection, migration runner
          migrations/             numbered SQL files
        qdrant/                   connection, collections
      features/
        profile/                  master resume, facts, resume reading
        sources/                  company boards, sync schedule
        jobs/                     filtering, ranking, search
        questions/                open questions, saved answers, scopes
        answering/                choosing each answer, in the spec's order
        tailoring/                tailoring, truth checks, PDF
        applications/             states, queueing, review, history
        submission/               submission rules, outcome handling
        settings/                 preferences, limits, provider keys
      integrations/
        job-boards/               shared interface and registry
          greenhouse/  lever/  ashby/
        ai/                       shared interface and registry
          claude/  openai-compatible/
        browser/                  Chrome launch, form pages, PDF printing
        embeddings/               local embedding model
      workers/                    pool, claiming, crash recovery, step order
    tests/                        integration tests across features
  web/
    src/
      main.tsx
      app/                        layout, navigation, live connection
      features/                   overview, jobs, review, applications, questions, profile, sources, settings
      components/                 controls used by two or more features
      lib/                        API client, formatting
  extension/
    src/
      background/                 backend connection, tab tracking
      content/                    form filling, confirmation detection
      popup/                      status, questions
      lib/                        messaging
packages/
  contracts/src/                  types and schemas shared by all apps, one folder per feature
  form-engine/src/
    scan/                         finding fields and labels
    fill/                         one file per kind of field
    outcome/                      confirmation, CAPTCHA and error detection
tests/
  test-form/                      local copies of the three form styles
  e2e/                            full journeys
```

Inside a server feature, files are named by role, for example in `questions/`:

- `questions.routes.ts`: HTTP input and output
- `questions.service.ts`: steps and coordination
- `questions.rules.ts`: pure decisions, such as an answer's scope
- `questions.repository.ts`: SQL
- `questions.rules.test.ts`: unit tests beside the code they cover

A feature has only the files it needs, and features use each other only through their services.

## 3. Design

**Finding jobs.** Each job board implements one interface: recognise a URL, list jobs, build the form
address. Boards sync a few at a time. Jobs passing the filters get an embedding and a score from cosine
similarity plus skill overlap.

**Workers.** An adjustable pool of parallel workers, each with its own browser session. A worker claims one
application with a Postgres row lock, so two can never hold the same one. Approved applications go first.
Only one application per company runs at a time.

**Preparing.**
1. Tailor the resume and check it against the master.
2. Open the form and read its fields.
3. Choose each answer. If a required answer is missing, save the questions and release the worker.
4. Fill the form without the resume file, take a screenshot, and mark it Ready.

**Submitting.**
1. Open a fresh form and compare it with the reviewed one. Any new or changed required field returns it to
   review.
2. Fill in the approved answers and PDF, then read every value back.
3. Record "submit pressed" in Postgres **before** clicking. After a crash, this is what prevents a second send.
4. Classify the page as confirmed, needs you, or unclear. Unclear is never retried.

**Questions.** Each is stored once per wording and scope. Saving an answer adds it to Qdrant and re-queues
every application that has no other open question.

**AI.** One interface: a prompt and a schema in, validated data out. Claude has its own implementation. Gemini,
Groq and custom share one. Job text is marked as untrusted, and the AI gets no tools.

**Extension.** Uses the same form engine as the workers. The dashboard link opens the real form in your Chrome,
the extension fills it, and you press Submit. It uses the "Needs you" path and marks the result.

**Safety.** The backend listens on 127.0.0.1 and accepts requests only from the dashboard and this extension.
Keys are encrypted with a key file kept outside the database.

**Data.** One table per record in section 8 of the spec. Unique constraints enforce one application per job and
one question per wording and scope.

**API**, all under `/api`:

- `profile`: read, save, upload resume
- `sources`: list, add, enable, sync
- `jobs`: search, hide
- `applications`: list, detail, queue, approve, edit answer, skip, retry, set outcome, PDF, screenshot
- `questions`: list, answer, edit, delete
- `settings`: read, save, set key, list models, pause
- `extension`: match a page, get fill data
- `ws`: live updates

## 4. Build order

Each step ends with something working and tested. I stop for your review after steps 3, 6 and 8.

1. **Foundation.** Folder structure, containers, migrations, config, server, request guard, WebSocket, test
   setup. (NFR-5, NFR-8)
2. **Settings and AI.** Providers, encrypted keys, model list, settings screen. (SET-1 to SET-4)
3. **Profile.** Upload, reading, correcting and saving the resume. (PRO-1 to PRO-4)
4. **Jobs.** Three job boards, sync, filters, ranking, Sources and Jobs screens. (JOB-1 to JOB-6)
5. **Form engine.** Read and fill all three form styles on the local test forms.
6. **Preparing.** Queue, workers, tailoring, answering, questions, live updates. (QUE, RES, ANS)
7. **Review and submission.** Review screen, approval, submission, crash recovery. (REV-1 to REV-4, REV-6,
   SUB-1 to SUB-5)
8. **Extension.** Filling, page detection, confirmation, questions. (EXT-1 to EXT-5)
9. **Volume.** Bulk approval, auto-submit, daily limit, and a run of 1,000 applications against the test form.
   (REV-5, SUB-6, NFR-1 to NFR-4)
10. **Finish.** Accessibility check, setup guide, `STATUS.md`. (NFR-7)

## 5. Testing

- **Rules:** unit tests for answer scope and order, truth checks, state changes and submission rules.
- **Shared tests:** every job board passes one suite and every AI provider another, using recorded responses.
- **Integration:** real Postgres and Qdrant with separate test data, and a fake AI provider.
- **End to end:** the nine acceptance scenarios in the spec, against local test forms.
- **Real sites:** listing jobs and reading form fields only. Nothing is filled in, uploaded or submitted.
- **Real AI:** one small manual check per provider you have a key for, since it costs money.

The MVP is finished when the "Done when" list in `intent.md` and all nine scenarios pass.

## 6. Risks

- **CAPTCHAs** may send many applications to you. Measure on your first 20 real applications before queueing
  hundreds.
- **Form changes** by a platform can break filling. Reading values back stops a wrong submission, and the
  extension is the fallback.
- **Similar questions** can look alike but need different answers. The guards are strict, so expect a few extra
  questions rather than wrong answers.
- **AI limits and cost** decide the speed for 1,000 jobs. Step 9 measures time using the fake provider, so the
  first real batch gives the true figure.
