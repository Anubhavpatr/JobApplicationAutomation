# Auth technical plan

**Status: approved. Progress is in `docs/STATUS.md`.**

How the Auth change is built, in which order, and what happens to every file. It relies on these documents and does not repeat
them:

- [intent.md](intent.md): what this change must achieve, and its "Done when" list
- [spec.md](../../spec.md): exact behaviour and binding rules. IDs such as ACC-2 refer to it
- [TECH_STACK.md](../../TECH_STACK.md): technologies
- [STANDARDS.md](../../STANDARDS.md): layers, abstraction, folders and traceability

**P1 to P7** are the seven parts of the build order in section 6.

## 1. Decisions

**Made by the user for this plan**

| Topic | Decision |
| --- | --- |
| AI workers | `npm start` runs everything in one program. In Docker, AI workers are their own container, and several can be started |
| New containers | Kafka, Prometheus, Loki and Grafana always start with `npm start`, each with a memory limit |
| Admin pages | A second page in the dashboard app at `/admin`, with its own code file. Users never download admin code |
| Merging | All parts stay on the `auth` branch. One pull request at the end |
| Reviews | The user asked for the whole plan to be built without stopping. The review takes place at the end |
| More AI workers | Started by hand with a command. Automatic scaling is an idea for later, because of the memory it needs |

**Made in this plan (proposed, change any of them)**

- **Identity is passed on, never guessed.** Every service and SQL function that touches personal data takes the user's ID as its
  first argument. Forgetting it is a type error, not a data leak.
- **The database also protects ownership.** Links between records include the owner, so Postgres refuses an application that
  points to another user's resume or question.
- **Kafka is for slow work, not for simple requests.** Large AI requests and all form work before review (scanning, reading, filling
  and refilling) go through Kafka. Anything that answers quickly stays a direct request. Section 3 lists both.
- **Postgres decides, Kafka wakes.** A Kafka message says only "step 512 is ready". The worker claims the step in Postgres. A lost
  or repeated message therefore cannot lose or repeat work.
- **The publisher keeps things fair.** It gives Kafka only a few steps per user at a time and fills up again as they finish. A user
  with 1,000 applications cannot block the others, although Kafka itself is first in, first out.
- **One place for every outgoing call.** It adds the tracing number, a timeout and measurements, and refuses to run while a
  database transaction is open.
- **Submitting stays as it is**, claimed from Postgres and without Kafka (STEP-6).
- **A session is a random token**, kept in a cookie that scripts cannot read. The extension has its own token, received by typing a
  short code from the dashboard into its popup.
- **Changing and cancelling plans** happens on Stripe's own customer pages, so we build no payment screens.

**Extra libraries**, besides those in `TECH_STACK.md`. Starting the build accepts them, and they are then added to that file:

| Library | Why |
| --- | --- |
| `@fastify/cookie` | Reads and sets the session cookie |
| `undici` | Checks which address a custom AI provider really resolves to at the moment of connecting (SEC-6) |
| `qrcode` | Shows the authenticator code as a picture to scan |
| `smtp-server` (tests only) | A local mail server, so tests never send real email |

## 2. Before starting

1. **MVP steps 9 and 10** (the run of 1,000 applications, and finishing) come first, as decided in `intent.md`. `STATUS.md` still
   lists them as not started. Any file they add or change is brought into section 5 before P1 begins.
2. **`.env`** gets the names listed under `.env.example` in section 5. The user fills in the values. The agent never reads `.env`.
3. **A backup.** `npm run backup` is run before the first start with P1. Without a recent backup, the move of existing data refuses
   to start.
4. **For P7**, the user creates a Stripe account in test mode and installs the Stripe CLI, which passes payment messages to this
   computer.

## 3. Design

### Accounts and access (ACC, SEC-1 to SEC-3)

- Endpoints are registered in one of three groups: public, user or admin. The server refuses to start if a route is in none.
- For each request: check the origin as today, read the session, load the account and role from Postgres, then compare with the
  group. An account with a temporary password reaches only the endpoints for replacing it.
- **Public:** sign in, ask for a password link, use a password link, health, Stripe messages, connecting the extension with a code,
  and the dashboard's own files, which contain no data. Connecting the extension counts as signing in under ACC-1.
- Tokens, links and codes are stored only as SHA-256 hashes, because they are long and random. Passwords use Argon2id. The short
  extension code is valid for 10 minutes, works once and has the same attempt limit as signing in.
- Live updates check the session when the connection opens and send each user only their own events. Closing a session closes them.

### Moving existing data (OWN-5)

1. The migration creates one account named "Existing data" without a password, if there is anything to move.
2. All personal records get this owner. The migration compares the number of records before and after, and undoes everything if they
   differ.
3. In the admin page Users, the admin gives this account the user's name and email address and passes on the password.
4. Keys saved in the dashboard become this user's own keys. Keys in `.env` become the shared keys.
5. The vector collection of saved questions is built again from Postgres with owners. Stored AI answers start empty.

### Kafka: what uses it (STEP, NFR-10, QUE-5)

The rule: **work goes through Kafka if it sends a large AI request, opens a form or Chrome, or must survive a restart.** Everything
else is a direct request, because a queue would only make it slower.

| Request | Way | Why |
| --- | --- | --- |
| Read an uploaded resume | Kafka | Large AI request with the whole resume |
| Write the resume and cover letter for a job | Kafka | The largest AI request, with resume and advert |
| Answer the questions of a form | Kafka | Several AI requests with the whole resume |
| Suggest job titles | Kafka | AI request with the whole resume |
| Suggest answers for all open questions | Kafka | Many AI requests at once |
| Scan a form and read its fields | Kafka | Opens Chrome and waits for another website |
| Print the PDFs | Kafka | Needs Chrome |
| Fill in a form, and fill it again after an edit | Kafka | Opens Chrome, and can take a minute |
| Send an email, read a subscription from Stripe, delete an account's files | Kafka | Waits for another service and must not be lost |
| Help with one answer on screen | Direct | One short AI request, and the user is waiting for it |
| Check whether two questions mean the same | Inside its step | A tiny AI request that belongs to "Answer the questions" |
| Check which providers work, list models | Direct, on a schedule | Small and free |
| Sign in, lists, saving answers and settings, approving | Direct | Only Postgres |
| Submit an approved application | Postgres queue, not Kafka | Must never happen twice (STEP-6). Its protection stays as it is |

### Kafka: how it is connected

```
Dashboard          Backend                    Postgres                 Publisher        Kafka topic      Consumer

"Queue" ---------> service --one transaction-> application + step
                                               + outbox record ------> picks fairly --> forms ---------> form worker --> Chrome
                                                                                        ai-requests ---> AI worker ----> askAi --> provider
                                                                                        ai-priority ---> AI worker ----> askAi --> provider
                                                                                        background ----> email, Stripe, clean-up
                                               result + next step <--one transaction---------------------- worker
<--live update--------------------------------
```

**Topics**

| Topic | Carries | Consumer | Runs in |
| --- | --- | --- | --- |
| `forms` | Scanning, reading, printing and filling | Form workers, as many as the setting "workers" allows (1 to 12) | The main program, because Chrome is there |
| `ai-requests` | Large AI requests of bulk work | AI workers | The main program with `npm start`. The `ai-worker` containers in Docker |
| `ai-priority` | Large AI requests a user is waiting for, such as an uploaded resume | AI workers, with places of their own, so bulk work cannot hold them up | As above |
| `background` | Email, Stripe, deleting data | One small worker | The main program |

Each topic has 12 partitions, so up to 12 consumers can share it. All consumers of a topic form one group, so each message goes to
one of them. Starting another `ai-worker` container makes Kafka share out the work again by itself.

**A message** holds the step's ID, its kind and the tracing number. Never a resume, question, answer, key or address of a form. The
worker reads everything else from Postgres.

**Kinds of steps**

| Kind | Topic | What it does | Next step |
| --- | --- | --- | --- |
| `read_form` | `forms` | Opens the form, scans it and saves its fields. Marks the application as Preparing | `write_documents` |
| `write_documents` | `ai-requests` | Writes and checks resume and letter. Skipped if they are still valid | `print_documents` |
| `print_documents` | `forms` | Makes both PDFs, if they changed | `choose_answers` |
| `choose_answers` | `ai-requests` | Chooses each answer. May end in Needs answers. Starts again at `write_documents` if the resume changed | `fill_form` |
| `fill_form` | `forms` | Fills a fresh copy of the form without attaching files, scans it again for new questions, takes the screenshot | Ready, or `choose_answers` if new questions appeared, at most 4 rounds |
| `read_resume` | `ai-priority` | Turns uploaded text into a profile for the user to check | None |
| `suggest_titles` | `ai-requests`, or `ai-priority` when asked by button | Suggests job titles | None |
| `suggest_answers` | `ai-requests` | Suggests an answer for one of many open questions | None |
| `send_email` | `background` | Creates the link or temporary password, then sends it | None |
| `sync_subscription` | `background` | Reads the current subscription from Stripe and saves it | None |
| `delete_account_data` | `background` | Removes files, vectors and stored answers of a deleted account | None |

**One application from start to review**

```
queued --> read_form --> write_documents --> print_documents --> choose_answers --> fill_form --> Ready
           forms         ai-requests         forms               ai-requests        forms
                                                                   |     ^            |
                                                                   |     +-- new -----+
                                                                   v       questions
                                                             Needs answers
```

Printing comes before the answers, so that the documents can be read while the application waits for answers, and a changed letter
also reaches forms that take the letter as text.

**Where other actions enter this chain**

| Action | Enters at |
| --- | --- |
| The user answers the last open question | `choose_answers` |
| The user changes an answer during review | `fill_form` |
| The user changes the cover letter | `print_documents` |
| "Try again" on a failed application | The step that failed |
| The form changed after approval | `read_form` |

Today one worker keeps the form open while the AI works. As steps, the form is opened again for each form step, so a waiting AI
request no longer occupies Chrome, and form work and AI work can grow separately.

**How one step runs**

1. A service saves its change, the step and the outbox record in one transaction. The status is Pending.
2. The publisher picks due records, a few per user in turn, sends them to Kafka, waits until Kafka confirms, and marks them
   Published. A Postgres lock lets only one publisher count and pick at a time. Paused users and disabled accounts are left out.
3. A consumer receives the message and claims the step in a short transaction, only if it was handed to Kafka and is not already
   claimed. The status is Processing. The claim also reserves the allowance (P7).
4. The message is confirmed to Kafka right after the claim, so a long AI request or a slow form does not disturb Kafka. From here
   Postgres guards the step.
5. The handler works with no transaction open and extends its claim every 30 seconds. AI steps call `askAi`, which contains
   guardrails, choice of provider and switching. Form steps use the shared Chrome.
6. A last transaction saves the result, sets Done and adds the next step with its outbox record. It succeeds only for the worker
   that holds the claim. A live update tells the dashboard.

**When something goes wrong**

| Problem | What happens |
| --- | --- |
| Kafka is down | Steps stay Pending in Postgres. The publisher sends them when Kafka is back. The dashboard says that work is waiting |
| Kafka lost its messages | A step that is Published but not claimed for 10 minutes is sent again |
| A message arrives twice | The second claim finds the step already taken or done, and does nothing |
| A worker stops | Its claim is not extended. After 2 minutes the publisher makes the step due again and releases the allowance |
| A form or provider fails for a moment | Retrying, after a growing pause, at most 5 times. Then the step and its application fail with the reason |
| No provider, key or plan is available | Waiting, without using up attempts. Continues when that changes |
| A form does not open because the job was closed | Fails at once, because trying again does not help |

**Other rules**

- System settings limit how many AI steps and form steps run at once. The publisher enforces this across all containers, so that more
  containers never break a provider's limits.
- Form steps and submitting share the setting "workers", because both use the same Chrome. Submitting goes first, as today.
- Of one user's applications to the same company, only one is prepared at a time, as today.
- Messages are kept in Kafka for 1 day. They are not needed afterwards, because Postgres has the record.
- Input and results that contain personal data stay in Postgres. For on-screen work they are deleted after 24 hours.
- Links and temporary passwords are created while sending, so they are never stored readably. If sending is repeated, the earlier
  link stops working.

### Traceability (OBS)

- The tracing number starts at the browser request or at the start of scheduled work. It is kept with the running code, saved with
  each step and outbox record, sent as a Kafka header, and returned to the browser with each error.
- The logger accepts only a fixed list of named fields. Of an error it records the kind, code and place in the code, but not the
  message, because messages from Postgres or a provider can contain personal data.
- Measurements are offered on a separate port that is not part of the dashboard's address. IDs are never used as labels.
- If Loki is unavailable, logs still appear in the terminal, and those for Loki are dropped once a limited buffer is full.
- Alert emails from Grafana use the mail server in `.env`, because Grafana cannot read the encrypted details of the admin page.

### Providers (PROV)

- **Candidates** are the user's own keys, then the shared keys if the user has a plan or trial. Within each, only allowed and
  working providers count, sorted by the admin's order of models. A provider chosen by hand moves to the front.
- **Order between keys.** "Own key first" (PLAN-4) is stronger than "best provider first" (PROV-2).
- **Health.** Every 5 minutes, and after a failure, each provider's list of models is requested in parallel. This costs nothing. A
  provider with repeated failures rests for 1, 2, 4 and at most 15 minutes.
- **Failover.** At most 4 attempts and 5 minutes per request. The retries inside each provider are reduced to 1, or a failing
  provider would hold up the switch for minutes.
- **Errors get a kind:** key, limit, credit, unreachable, provider problem, unusable reply, or stopped by our checks. The kind decides
  between switching, trying again and asking the user.

### Guardrails (GRD)

All AI requests pass through `askAi`, where the checks sit before and after the provider. Each request must state which part is
instruction, the user's material and untrusted text. Without this it does not compile. Untrusted text is put between markers that
are random per request. Hidden characters are removed, and typical orders to an AI are flagged on the application for review.

### Answer help (HELP)

"Help me answer" sends one short AI request directly and shows the version when it arrives, within 60 seconds at most. It does not wait
behind bulk work in Kafka, but passes the same guardrails, choice of provider and allowance. "Suggest answers for all" creates one
`suggest_answers` step per question, and the suggestions appear one by one. Versions are kept for the question until it is
answered, and 24 hours at most. Questions reserved for the user are refused by the backend, not only hidden.

### Plans and allowance (PLAN)

- **Unit.** One millionth of a US dollar of provider cost, calculated from the tokens the provider reports and the price per model in
  the admin's model list. A model without a price cannot be used with shared keys. Users see a percentage, not units.
- **Never exceeded.** A claim reserves an estimate. Before each AI request, the reserve must cover its highest possible cost, which is
  limited by a maximum reply length. If not, it is raised in its own short transaction or the step waits. Afterwards the real cost
  is counted and the rest is released.
- **Payment.** The user pays on Stripe's page. The verified message is saved once by its ID together with a `sync_subscription`
  step. That step asks Stripe for the current state, so messages that arrive late or out of order do no harm.
- **Price changes** apply to new subscriptions. Existing ones keep their price until the user changes plan.
- **An upgrade** raises the allowance at once. What was already used in the month still counts.

## 4. Database and endpoints

### Migrations

| File | Part | Contents |
| --- | --- | --- |
| `005_accounts.sql` | P1 | `accounts`, `sessions`, `one_time_links`, `extension_codes`, `activity` |
| `006_ownership.sql` | P1 | Owner on all personal records, moves existing data, compares counts. `resume_versions`, `job_scores`, `sources_turned_off`, `user_settings`, `system_settings`, `own_ai_keys`. An application becomes unique per user and job |
| `007_steps_and_outbox.sql` | P3 | `steps` with status, attempts, claim, tracing number, input and result. `outbox` |
| `008_email_and_limits.sql` | P4 | `email_settings`, `sent_emails` without their content, `sign_in_attempts` |
| `009_providers.sql` | P5 | `shared_ai_keys`, `ai_models` with order and price, `provider_status`, `ai_use`. Review flags on applications |
| `010_answer_help.sql` | P6 | `answer_versions` |
| `011_plans.sql` | P7 | `plans`, `subscriptions`, `allowance_periods`, `payments`, `payment_messages`. Reservation columns on `ai_use` |

### Endpoints, all under `/api`

| Group | Endpoints | Part |
| --- | --- | --- |
| Public | `POST /sign-in`, `POST /sign-in/code`, `POST /password/link`, `POST /password/set`, `POST /extension/connect`, `GET /health`, `POST /payment-messages` | P1, P4, P7 |
| User | Everything that exists today, limited to the user's own data | P1 |
| User | `GET /me`, `POST /sign-out`, `POST /sign-out/everywhere`, `PUT /me/password`, `PUT /me/email`, `POST /me/delete` | P1, P4 |
| User | `POST /extension/code`, `GET /extension/connections`, `DELETE /extension/connections/:id` | P1 |
| User | `GET /steps/:id` | P3 |
| User | `GET /providers`, `PUT /providers/choice` | P5 |
| User | `POST /questions/:id/help`, `POST /applications/:id/help`, `POST /questions/help-all`, `GET /help/:id` | P6 |
| User | `GET /plans`, `POST /plans/:id/pay`, `POST /plans/manage`, `GET /allowance` | P7 |
| Admin, under `/admin` | `users`, `users/:id/...` for state, access, sessions and email check | P1, P4 |
| Admin | `email`, `email/test`, `email/failed`, `activity`, `system`, `steps/failed`, `steps/:id/retry` | P3, P4 |
| Admin | `providers`, `providers/keys/:provider`, `models`, `usage` | P5 |
| Admin | `plans`, `users/:id/plan` | P7 |

`GET /me` and signing out are also available to admins, who otherwise cannot use user endpoints. `PUT /settings/keys/:provider` and
`GET /settings/models/:provider` keep their addresses and now concern the user's own keys.

## 5. Every folder and file

**New** files are created, **Changed** files are edited, **Removed** files are deleted, and **Kept** files are not touched. Test files
are listed beside what they test. Generated folders (`node_modules/`, `dist/`), the Git folder and the private `data/` folder are
left out. `data/` gains `data/backups/`, and stays outside version control.

### `/` (project root)

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `package.json` | Changed P1, P2 | Commands and shared development tools. Adds `backup` and `reset-admin`, and `smtp-server` for tests. `db` now also starts Kafka and monitoring |
| `package-lock.json` | Changed P1 to P7 | Exact versions of all libraries. Changes by itself with each new one |
| `docker-compose.yml` | Changed P2, P3 | Containers. Adds Prometheus, Loki, Grafana, Kafka and `ai-worker`, with memory limits and ports on 127.0.0.1 only. Passes `.env` to the application, which it does not do today. Corrects the comment that there is no sign-in |
| `Dockerfile` | Changed P3 | The application image, also used by `ai-worker`. The health check has to work for both roles |
| `.dockerignore` | Kept | Keeps secrets and personal data out of the image |
| `.env.example` | Changed P1, P2, P4, P7 | Names of all settings, without real values. Adds `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `PUBLIC_URL`, `GRAFANA_PASSWORD`, addresses of Kafka and Loki, `SMTP_*`, `STRIPE_*` |
| `.gitignore` | Kept | Already leaves out `.env` and `data/` |
| `.mcp.json` | Kept | Browser tool for the coding agent |
| `AGENTS.md` | Kept | Rules for agents. Changes only if the user moves to another stage |
| `tsconfig.json` | Kept | Type checking for all code |
| `vitest.volume.config.ts` | New (MVP step 9) | The volume run, separate because it takes long |
| `vitest.config.ts` | Changed P1 to P7 | Test projects. Adds test values for the new settings, so that tests never use the user's topics, logs, mail server or Stripe account |

### `.github/workflows/`, `.claude/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `.github/workflows/ci.yml` | Changed P2, P3 | Checks on every push. Needs made-up passwords for Grafana and the admin, more time for the extra containers, and a check that `ai-worker` starts |
| `.claude/settings.json` | Kept | Permissions of the coding agent |
| `.claude/skills/brand/SKILL.md` | Kept | Placeholder for a visual style |

### `monitoring/` (new)

Everything Grafana, Prometheus and Loki need, so that they are ready at the first start.

| File | State | Use |
| --- | --- | --- |
| `monitoring/prometheus/prometheus.yml` | New P2 | Where and how often measurements are collected, for `npm start` and for Docker |
| `monitoring/loki/loki.yml` | New P2 | Log storage, and deletion after 30 days |
| `monitoring/grafana/provisioning/datasources/datasources.yml` | New P2 | Connects Grafana to Prometheus and Loki |
| `monitoring/grafana/provisioning/dashboards/dashboards.yml` | New P2 | Tells Grafana where the dashboards are |
| `monitoring/grafana/provisioning/alerting/alerts.yml` | New P2, changed P3, P5, P7 | Alerts: errors rise, work is stuck, no provider works, payment messages fail |
| `monitoring/grafana/dashboards/overview.json` | New P2 | Requests, errors, response times, health |
| `monitoring/grafana/dashboards/ai.json` | New P2, changed P5 | AI requests, time, failures, cost and switches |
| `monitoring/grafana/dashboards/queue.json` | New P3 | Waiting work, oldest outbox record, retries, time per step |
| `monitoring/grafana/dashboards/security.json` | New P4 | Failed sign-ins, refusals, limits reached |
| `monitoring/grafana/dashboards/business.json` | New P7 | Plans, trials, allowance, payment failures |

### `docs/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `docs/changes/auth/intent.md` | Kept | What this change must achieve |
| `docs/changes/auth/plan.md` | New | This plan |
| `docs/changes/mvp/intent.md` | Kept | What the MVP achieves |
| `docs/changes/mvp/plan.md` | Kept | How the MVP was built |
| `docs/spec.md` | Changed P6 and at the end | STEP-1 says that all AI work uses the queue. P6 adds that one short answer on screen is asked directly. At the end, the "not built yet" note is removed |
| `docs/TECH_STACK.md` | Changed P1 to P7 | Adds the extra libraries of section 1, the ports, and exact versions |
| `docs/STATUS.md` | Changed P1 to P7 | Progress of each part, and how to try it. Removes "Accounts" from the ideas |
| `docs/STANDARDS.md` | Changed P3 | One row in its table of abstractions: Kafka is used directly, without an interface |
| `docs/REVIEW.md` | Kept | Review policy |
| `docs/IMPROVE.md` | Kept | Followed at the end, before merging |

### `apps/server/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `apps/server/package.json` | Changed P1 to P7 | Libraries of the backend. Adds those for each part, and scripts for the commands |

#### `apps/server/src/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `main.ts` | Changed P1, P2, P3, P5 | Starts the backend. Creates the first admin, starts logging and measuring first, starts only the parts that belong to its role, and stops them in order |

#### `apps/server/src/app/`

The web server and who may use it.

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `trace-requests.ts` | New P2 | Gives each request its tracing number, measures and logs it |
| `session-cookie.ts` | New P1 | Sets and removes the session cookie |
| `server.ts` | Changed P1, P2, P4, P7 | Builds the web server. Registers routes in the three access groups, protects live updates, returns the tracing number with errors, serves `/admin`, and keeps the raw text of Stripe messages for checking the signature |
| `access.ts` | New P1 | The three groups. Reads the session, loads the account, refuses what is not allowed, and stops the start if a route has no group |
| `access.test.ts` | New P1 | Tests the decision for each kind of account and group |
| `rate-limits.ts` | New P4 | General limits for visitors and users (SEC-4) |
| `health.ts` | Changed P3 | Health report. Also shows whether Kafka is reachable, without making the whole unhealthy, because work waits safely |
| `request-guard.ts` | Changed P1, P7 | Refuses other websites. Its comment says there is no sign-in, and Stripe's messages need an exception for their one address |
| `request-guard.test.ts` | Changed P7 | Adds the exception for Stripe, and that nothing else gets it |

#### `apps/server/src/commands/` (new)

Run by hand in the terminal.

| File | State | Use |
| --- | --- | --- |
| `back-up.ts` | New P1 | Saves a copy of the database in `data/backups/` |
| `reset-first-admin.ts` | New P1 | Sets a new password for the first admin and ends that account's sessions (ACC-2) |

#### `apps/server/src/config/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `environment.ts` | Changed P1 to P4, P7 | Reads settings from the environment. Adds the new names, the program's role, and a check that explains what is missing |
| `encryption.ts` | Kept | Encrypts keys. Also used for the mail password and authenticator secrets |
| `encryption.test.ts` | Kept | Tests it |

#### `apps/server/src/database/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `postgres/connection.ts` | Changed P1, P2 | Connection pool. Lets SQL functions take part in an open transaction, and uses the shared logger |
| `postgres/transaction.ts` | New P1 | Runs several changes together and undoes all on an error. Replaces the begin and commit code written out in several files, and marks that a transaction is open |
| `postgres/backups.ts` | New P1 | Finds the latest backup |
| `postgres/listen.ts` | New P1 | Receives Postgres notifications, which carry live updates between programs |
| `postgres/migrate.ts` | Changed P1 | Applies migrations. Refuses to move existing data without a recent backup |
| `postgres/migrations/001_settings_and_profile.sql` | Kept | First tables. Applied migrations are never edited |
| `postgres/migrations/002_jobs.sql` | Kept | Boards, jobs, search preferences |
| `postgres/migrations/003_applications.sql` | Kept | Applications, history, questions |
| `postgres/migrations/004_submission.sql` | Kept | Protection against sending twice |
| `postgres/migrations/005_accounts.sql` | New P1 | See section 4 |
| `postgres/migrations/006_ownership.sql` | New P1 | See section 4 |
| `postgres/migrations/007_steps_and_outbox.sql` | New P3 | See section 4 |
| `postgres/migrations/008_email_and_limits.sql` | New P4 | See section 4 |
| `postgres/migrations/009_providers.sql` | New P5 | See section 4 |
| `postgres/migrations/010_answer_help.sql` | New P6 | See section 4 |
| `postgres/migrations/011_plans.sql` | New P7 | See section 4 |
| `qdrant/connection.ts` | Changed P2 | Vector database connection. Sends its calls through the shared place for outgoing calls |
| `qdrant/ai-questions.ts` | Changed P1 | Questions the AI has answered. Stores the owner, and can delete one user's |
| `qdrant/saved-questions.ts` | Changed P1 | Finds similar saved answers. Searches only the user's own, in a new collection built from Postgres |
| `qdrant/job-vectors.ts` | Kept | Vectors of jobs, which are shared |
| `redis/connection.ts` | Changed P2 | Cache connection. Shared logger and measurements |
| `redis/ai-answers.ts` | Changed P1 | Stored AI answers. The owner becomes part of each key, and counts are per user |

#### `apps/server/src/errors/`, `live-updates/`, `text/`, `truth/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `errors/user-facing-error.ts` | Kept | Errors with a message meant for the user |
| `live-updates/live-updates.ts` | Changed P1 | Announces changes. Each event gets an owner or is meant for everyone, and travels through Postgres, so that events of the AI container reach the dashboard |
| `text/fold-text.ts` | Kept | Makes different spellings comparable |
| `text/resume-text.ts` | Kept | The resume as numbered text, without contact details |
| `text/skills.ts` | Kept | Recognises skills |
| `truth/truth.rules.ts` | Kept | Checks written text against the resume |
| `truth/truth.rules.test.ts` | Kept | Tests it |

#### `apps/server/src/tracing/` (new)

The only code that knows about Loki and Prometheus.

| File | State | Use |
| --- | --- | --- |
| `context.ts` | New P2 | Carries tracing number, account, application and step through the running code |
| `logger.ts` | New P2 | Writes logs to the terminal and Loki, and lets through only the allowed fields |
| `logger.test.ts` | New P2 | A made-up resume, password and key never appear in a log |
| `metrics.ts` | New P2, changed P3 to P5, P7 | All measurements, with their allowed labels |
| `metrics-server.ts` | New P2 | Offers measurements and the worker's health on a separate port |
| `call-service.ts` | New P2, changed P3 | Every outgoing call: timeout, measurement, tracing number, and from P3 the refusal inside a transaction |
| `call-service.test.ts` | New P2 | Tests timeouts, measurements and the refusal |

#### `apps/server/src/features/accounts/` (new)

| File | State | Use |
| --- | --- | --- |
| `accounts.routes.ts` | New P1, changed P4 | Sign in, sign out, own account, password |
| `accounts.admin-routes.ts` | New P1, changed P4 | Users page: P1 creates accounts without email and hands over existing data, P4 adds the rest |
| `accounts.service.ts` | New P1, changed P4 | Creating, disabling, enabling and changing accounts |
| `accounts.repository.ts` | New P1, changed P4 | SQL for accounts |
| `accounts.rules.ts` | New P1 | Pure decisions: which way of changing a password is allowed, whether an admin may be disabled |
| `accounts.rules.test.ts` | New P1 | Tests each row of the email check table in `intent.md` |
| `first-admin.ts` | New P1 | Creates the first admin from `.env`, or says what is wrong |
| `passwords.ts` | New P1 | Hashes, compares and judges passwords, and makes temporary ones |
| `passwords.test.ts` | New P1 | Tests it |
| `data/common-passwords.txt` | New P1 | Passwords that are refused |
| `data/README.md` | New P1 | Source and licence of that list |
| `sessions.service.ts` | New P1 | Starts, checks and ends sessions of dashboard and extension |
| `sessions.repository.ts` | New P1 | SQL for sessions |
| `authenticator.ts` | New P1 | Sets up and checks codes. Each code works once |
| `authenticator.test.ts` | New P1 | Tests it |
| `one-time-links.ts` | New P4 | Creates and uses links for passwords and email addresses |
| `sign-in-attempts.ts` | New P4 | Slows down wrong attempts, counted in Postgres (SEC-4, SEC-5) |
| `sign-in-attempts.test.ts` | New P4 | The attacker is slowed down while the real user gets in |
| `delete-account.ts` | New P4, changed P7 | Deletes an account and starts the removal of its files, vectors and stored answers. P7 cancels its subscription |

#### `apps/server/src/features/activity/` (new)

| File | State | Use |
| --- | --- | --- |
| `activity.service.ts` | New P1 | Records sign-ins, refusals, admin actions and plan changes (SEC-7) |
| `activity.repository.ts` | New P1 | SQL for it |
| `activity.admin-routes.ts` | New P4 | The admin page Activity |

#### `apps/server/src/features/ai/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `ai.service.ts` | Changed P1, P2, P5, P7 | The one place for AI requests. Takes the user, passes through guardrails, provider choice and failover, and records use. P7 adds the allowance |
| `ai.routes.ts` | Changed P1 | Reuse of answers. Limited to the user's own |
| `stored-answers.ts` | Changed P1, P2 | Stored answers. Separate per user, and uses the shared logger |
| `same-meaning.ts` | Kept | Decides whether two questions mean the same |
| `same-meaning.test.ts` | Kept | Tests it |
| `ai-use.repository.ts` | New P5, changed P7 | One record per AI request: provider, model, cost, whether it switched (PROV-6) |

#### `apps/server/src/features/guardrails/` (new)

| File | State | Use |
| --- | --- | --- |
| `check-input.ts` | New P5 | Separates instructions from untrusted text, removes hidden characters, finds orders to the AI, limits size (GRD-2) |
| `check-input.test.ts` | New P5 | Tests it with harmful job adverts |
| `check-output.ts` | New P5 | Refuses instructions, keys, unexpected links and program code in replies (GRD-3) |
| `check-output.test.ts` | New P5 | Tests it |

#### `apps/server/src/features/providers/` (new)

| File | State | Use |
| --- | --- | --- |
| `providers.routes.ts` | New P5 | The user's list of providers, their state, and the choice |
| `providers.admin-routes.ts` | New P5 | Shared keys, order and prices of models |
| `providers.service.ts` | New P5 | Combines keys, settings and state into candidates |
| `providers.repository.ts` | New P5 | SQL for own and shared keys, models and state |
| `providers.rules.ts` | New P5 | Pure decision: which provider comes first and which next |
| `providers.rules.test.ts` | New P5 | Tests order, switched-off providers and own keys |
| `failover.ts` | New P5 | Tries the candidates one after another within the limits |
| `failover.test.ts` | New P5 | Tests each kind of error |
| `provider-health.ts` | New P5 | Checks all providers in parallel and lets failing ones rest |
| `custom-address.ts` | New P5 | Refuses addresses inside the server's own network (SEC-6) |
| `custom-address.test.ts` | New P5 | Tests local, private and redirected addresses |
| `starting-models.ts` | New P5 | First order and prices of models, checked against the providers' pages during the build |

#### `apps/server/src/features/answer-help/` (new)

| File | State | Use |
| --- | --- | --- |
| `answer-help.routes.ts` | New P6 | Asks for help and reads versions |
| `answer-help.service.ts` | New P6 | Builds the request, asks directly for one answer or creates steps for many, checks the reply against the resume, refuses questions reserved for the user |
| `answer-help.repository.ts` | New P6 | SQL for versions |
| `answer-help.rules.ts` | New P6 | Turns buttons such as "shorter" into instructions, and "best quality" into a model |
| `answer-help.rules.test.ts` | New P6 | Tests it |

#### `apps/server/src/features/answering/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `answering.service.ts` | Changed P1, P3, P5 | Chooses each answer. Takes the user, records which saved answer was used, receives the finished letter instead of waiting for it, and marks advert and questions as untrusted |
| `answering.rules.ts` | Kept | Which questions only the user may answer. Also used by answer help |
| `answering.rules.test.ts` | Kept | Tests it |

#### `apps/server/src/features/applications/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `applications.service.ts` | Changed P1, P3, P5 | Queueing and states. Takes the user, records resume version and preferences, and creates steps. "Waiting for" becomes a reason per user from the steps instead of one shared note |
| `applications.repository.ts` | Changed P1, P3 | SQL. Every statement is limited to the owner. Claiming remains only for submitting, and each change of state saves its step in the same transaction |
| `applications.routes.ts` | Changed P1 | Endpoints. Pass on the user. A file is sent only after checking its owner |
| `preparing.service.ts` | New P3 | What the five steps of preparing read and save, and which step follows |
| `applications.rules.ts` | Kept | Allowed changes of state, and the limit per company |
| `applications.rules.test.ts` | Kept | Tests it |
| `review.service.ts` | Changed P1, P3 | Approval and edits. Takes the user, and an edit creates a new step |

#### `apps/server/src/features/documents/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `documents.service.ts` | Changed P1, P3, P5 | Writes the resume and letter. Writing and printing become separate steps, takes the user, marks the advert as untrusted, and can remove an application's files |
| `document-html.ts` | Kept | Layout of both PDFs |

#### `apps/server/src/features/email/` (new)

| File | State | Use |
| --- | --- | --- |
| `email.admin-routes.ts` | New P4 | The admin page Email |
| `email.service.ts` | New P4 | Chooses between saved details and `.env`, creates sending steps, records the result |
| `email.repository.ts` | New P4 | SQL for details and sent emails, without their content |
| `email-texts.ts` | New P4 | The wording of each email |

#### `apps/server/src/features/extension/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `extension.routes.ts` | Changed P1 | Endpoints of the extension. Adds the code, connecting, and the list of connections |
| `extension.service.ts` | Changed P1 | Finds the application for a page. Only the user's own |
| `extension-codes.ts` | New P1 | Creates and uses the short code (EXT-6) |
| `extension-codes.repository.ts` | New P1 | SQL for it |

#### `apps/server/src/features/jobs/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `jobs.repository.ts` | Changed P1 | SQL for jobs. Scores move to a table per user, and "has an application" and "board turned on" become questions about one user |
| `jobs.service.ts` | Changed P1 | Lists and candidates. Takes the user |
| `jobs.routes.ts` | Changed P1 | Endpoints. Pass on the user |
| `ranking.ts` | Changed P1, P2 | Scores jobs. Runs for each user in turn, with a problem note per user and the shared logger |
| `job-score.ts` | Kept | Calculates a score |
| `title-words.ts` | Kept | Compares job titles |
| `matching.test.ts` | Kept | Tests both |

#### `apps/server/src/features/places/`

Places are the same for everyone, so nothing here changes.

| File | State | Use |
| --- | --- | --- |
| `places.routes.ts` | Kept | Searches places |
| `place-index.ts` | Kept | Finds places by name |
| `place-index.test.ts` | Kept | Tests it |
| `read-location.ts` | Kept | Reads places from a job's location |
| `read-location.test.ts` | Kept | Tests it |
| `countries-in-text.ts` | Kept | Finds countries in a sentence |
| `data/cities.tsv` | Kept | Cities |
| `data/regions.tsv` | Kept | Regions |
| `data/countries.tsv` | Kept | Countries |
| `data/README.md` | Kept | Source and licence |

#### `apps/server/src/features/plans/` (new)

| File | State | Use |
| --- | --- | --- |
| `plans.routes.ts` | New P7 | Plans, paying, managing a subscription, allowance left |
| `plans.admin-routes.ts` | New P7 | The admin page Plans, and giving a plan without payment |
| `plans.service.ts` | New P7 | Plans, subscriptions and the free trial |
| `plans.repository.ts` | New P7 | SQL for them |
| `allowance.service.ts` | New P7 | Reserves, counts and releases allowance |
| `allowance.repository.ts` | New P7 | SQL that cannot go below zero, even with many workers |
| `allowance.rules.ts` | New P7 | Pure decisions: cost of a request, who pays, what an upgrade changes |
| `allowance.rules.test.ts` | New P7 | Tests every row of "Who pays for an AI request" in `intent.md` |
| `payment-messages.routes.ts` | New P7 | Receives Stripe messages, checks the signature and saves each once |

#### `apps/server/src/features/profile/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `profile.service.ts` | Changed P1, P3, P5 | Resume and facts. Takes the user, keeps each saved version, reads an upload as a step, and marks its text as untrusted |
| `profile.repository.ts` | Changed P1 | SQL. Saving adds a version instead of overwriting (OWN-3) |
| `profile.routes.ts` | Changed P1, P3 | Endpoints. Pass on the user. An upload returns a step to follow instead of making the browser wait |
| `resume-file.ts` | Kept | Reads text from PDF, DOCX, TXT and MD |

#### `apps/server/src/features/questions/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `questions.service.ts` | Changed P1, P2, P5 | Questions and saved answers. Only the user's own, with the shared logger and marked untrusted text |
| `questions.repository.ts` | Changed P1 | SQL. A question is unique per user, and uses the shared transaction code |
| `questions.rules.ts` | Kept | Scope and fit of an answer |

#### `apps/server/src/features/search-preferences/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `search.service.ts` | Changed P1, P2, P3 | Titles and places. Per user, suggestions become a step, shared logger |
| `search.repository.ts` | Changed P1 | SQL. One record per user instead of one in total |
| `search.routes.ts` | Changed P1, P3 | Endpoints. Pass on the user, and return the step for new suggestions |

#### `apps/server/src/features/settings/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `settings.service.ts` | Changed P1, P5 | Settings per user. In P5 the choice of provider and the keys move to `providers/`, because failover and admin need them too |
| `settings.repository.ts` | Changed P1, P5 | SQL. One record per user. The SQL for keys moves with them |
| `settings.routes.ts` | Changed P1, P5 | Endpoints. Pass on the user. Adding a key asks for the password (SEC-3) |
| `system-settings.service.ts` | New P1 | Settings for everyone, such as the number of workers |
| `system-settings.repository.ts` | New P1 | SQL for them |
| `system-settings.routes.ts` | New P1 | Reading and changing them, for the admin |

#### `apps/server/src/features/sources/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `sources.service.ts` | Changed P1, P2 | Company boards. Turning one off counts for one user. A board is read while at least one user has it on. Shared logger |
| `sources.repository.ts` | Changed P1 | SQL for that choice |
| `sources.routes.ts` | Changed P1, P2 | Endpoints. Pass on the user, shared logger |
| `starter-companies.ts` | Kept | First list of companies |

#### `apps/server/src/features/steps/` (new)

| File | State | Use |
| --- | --- | --- |
| `steps.service.ts` | New P3, changed P7 | Creates, claims, finishes, retries and fails steps. P7 reserves allowance with the claim |
| `steps.repository.ts` | New P3 | SQL for steps |
| `steps.rules.ts` | New P3 | Allowed changes of status, pause between attempts, what each kind of error leads to |
| `steps.rules.test.ts` | New P3 | Tests it against the table in section 6 of the specification |
| `outbox.repository.ts` | New P3 | Adds records, picks due ones fairly per user, marks them as published |
| `steps.routes.ts` | New P3 | State and result of the user's own step |
| `steps.admin-routes.ts` | New P3 | Failed steps, and starting them again. Shows no content |

#### `apps/server/src/features/submission/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `prepared-form.ts` | Changed P1 | What the user approved. Takes the name from the resume version of the application, not from today's profile |
| `submission.rules.ts` | Kept | Decides the result of a submission |
| `submission.rules.test.ts` | Kept | Tests it |

#### `apps/server/src/features/usage/` (new)

| File | State | Use |
| --- | --- | --- |
| `usage.admin-routes.ts` | New P5, changed P7 | The admin page Usage: counts only, never content (ADM-5) |
| `usage.repository.ts` | New P5, changed P7 | SQL for the counts |

#### `apps/server/src/integrations/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `ai/ai-provider.ts` | Changed P5 | The shared interface. A reply also reports tokens used, a request gets a maximum length, and errors get a kind |
| `ai/ai-provider.test.ts` | Changed P5 | Tests all providers alike. Adds use, length and kinds of errors |
| `ai/claude/claude.ts` | Changed P2, P5 | Connection to Claude. Measured, reports use, fewer retries of its own |
| `ai/openai-compatible/openai-compatible.ts` | Changed P2, P5 | Connection to Gemini, Groq and custom. The same, plus the check of custom addresses |
| `ai/parse-answer.ts` | Changed P5 | Reads the reply. Reports the kind "unusable reply" |
| `ai/registry.ts` | Kept | List of providers |
| `browser/chrome.ts` | Changed P2 | Starts Chrome. Shared logger |
| `browser/form-page.ts` | Changed P2 | Works on a form. Opening it is measured |
| `browser/print-pdf.ts` | Kept | Makes PDFs |
| `browser/shared-chrome.ts` | Changed P3 | One Chrome for all browser work. Lends it out, and closes it after 30 seconds without work |
| `embeddings/embeddings.ts` | Changed P2 | Local language model. Its first download is measured and logged |
| `job-boards/fetch-listing.ts` | Changed P2 | Reads a board. Measured, with the tracing number in our logs only |
| `job-boards/job-board.ts` | Kept | Shared interface of boards |
| `job-boards/job-board.test.ts` | Kept | Tests all boards alike |
| `job-boards/html-to-text.ts` | Kept | Advert as plain text |
| `job-boards/registry.ts` | Kept | List of boards |
| `job-boards/ashby/ashby.ts` | Kept | Ashby |
| `job-boards/greenhouse/greenhouse.ts` | Kept | Greenhouse |
| `job-boards/lever/lever.ts` | Kept | Lever |
| `kafka/kafka.ts` | New P3 | Connects to Kafka, sends messages and waits for confirmation, receives as part of a group, and reports whether Kafka is reachable |
| `kafka/topics.ts` | New P3 | The topics `forms`, `ai-requests`, `ai-priority` and `background`, their partitions and how long messages are kept. Creates them at start |
| `email/smtp.ts` | New P4 | Sends through SMTP or secure SMTP, and refuses unencrypted connections (MAIL-1) |
| `stripe/stripe.ts` | New P7 | Payment page, customer pages, subscriptions, prices and signature check |

#### `apps/server/src/workers/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `start-workers.ts` | New P3 | Starts the work that belongs to the program's role, and stops it in order |
| `application-workers.ts` | Changed P2, P3 | Today prepares and submits. Keeps only submitting, because preparing becomes steps. Shared logger and tracing number |
| `prepare-application.ts` | Removed P3 | Its work moves to the five files in `workers/steps/` that start with an application step |
| `submit-application.ts` | Changed P1, P2 | Sends an approved application. Takes the owner, does not press Submit for a disabled account, shared logger. Its protection against sending twice stays the same |
| `explain-error.ts` | Changed P2 | Plain words for errors. Mentions the tracing number instead of "the backend's window" |
| `job-updates.ts` | Changed P1, P2, P3 | Scheduled work. For all users, with a tracing number per round. Title suggestions become steps |
| `publisher.ts` | New P3 | Sends outbox records to Kafka, fairly and within the limits. Releases claims that ran out, and sends lost messages again |
| `step-consumer.ts` | New P3 | Receives messages of the topics that belong to its role, claims steps, runs the right handler and saves the result |
| `step-handlers.ts` | New P3, changed P4, P6, P7 | Which file handles which kind of step |
| `steps/read-form.ts` | New P3 | Handler of `read_form`. Opens and scans the form in Chrome |
| `steps/write-documents.ts` | New P3 | Handler of `write_documents`. A large AI request |
| `steps/choose-answers.ts` | New P3 | Handler of `choose_answers`. Several AI requests |
| `steps/print-documents.ts` | New P3 | Handler of `print_documents`. Uses Chrome |
| `steps/fill-form.ts` | New P3 | Handler of `fill_form`. Fills the form in Chrome and looks for new questions |
| `steps/read-resume.ts` | New P3 | Handler of `read_resume`. A large AI request |
| `steps/suggest-titles.ts` | New P3 | Handler of `suggest_titles`. An AI request with the resume |
| `steps/send-email.ts` | New P4 | Handler of `send_email` |
| `steps/delete-account-data.ts` | New P4 | Handler of `delete_account_data` |
| `steps/suggest-answers.ts` | New P6 | Handler of `suggest_answers`. One of many answers |
| `steps/sync-subscription.ts` | New P7 | Handler of `sync_subscription` |

#### `apps/server/tests/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `api.test.ts` | Changed P1, P3, P5 | General endpoints. Signs in first, and expects a step for uploads |
| `ai-reuse.test.ts` | Changed P1, P5 | Reuse of answers. Adds that two users never share one |
| `extension.test.ts` | Changed P1 | The extension in Chrome. Connects with a code first |
| `jobs.test.ts` | Changed P1 | Jobs and boards. Two users with different choices and scores |
| `preparing.test.ts` | Changed P1, P3 | Preparing. The same expectations, now through steps |
| `submitting.test.ts` | Changed P1 | Submitting. Signs in first. Its rules stay the same |
| `sign-in.test.ts` | New P1, changed P4 | First admin, sessions, authenticator code, temporary passwords, links |
| `endpoint-access.test.ts` | New P1 | Calls every registered endpoint as visitor, user and admin. New endpoints are covered by themselves |
| `ownership.test.ts` | New P1 | Two users try to reach each other's data in every way |
| `moving-data.test.ts` | New P1 | Data of a database from before this change keeps its counts, and a missing backup stops the move |
| `tracing.test.ts` | New P2, changed P3 | One number from request to result, nothing personal recorded, everything works without monitoring |
| `steps.test.ts` | New P3 | Every row of "When something goes wrong" in section 3: nothing lost or done twice |
| `spike.test.ts` | New P3 | 1,000 AI steps and many form steps of several users: none lost, fair, limits kept, dashboard responsive |
| `no-network-in-transaction.test.ts` | New P3 | Runs the main journeys and fails if any connection is used while a transaction is open |
| `accounts-admin.test.ts` | New P4 | Three ways to add a user, disabling, deleting, last admin |
| `email.test.ts` | New P4 | SMTP and secure SMTP, refused unencrypted connection, repeated sending |
| `rate-limits.test.ts` | New P4 | Each limit, also without Redis |
| `providers.test.ts` | New P5 | Switching, all providers down, switched-off providers receive nothing |
| `guardrails.test.ts` | New P5 | A harmful advert changes neither resume nor answers |
| `answer-help.test.ts` | New P6 | One answer comes directly even while bulk work waits, many come as steps. Versions, choice of model, refused kinds of questions |
| `plans.test.ts` | New P7 | Payment, repeated and forged messages, unpaid month, trial, many workers at the limit |
| `support/bench.ts` | Changed P1, P3 | Shared test setup. Creates and signs in users, clears the new tables, starts the step workers |
| `support/chrome-with-extension.ts` | Kept | Chrome with the extension |
| `support/fake-ai.ts` | Changed P5 | Imitated AI. Reports tokens and can fail in each way |
| `support/fake-embeddings.ts` | Kept | Imitated language model |
| `support/run-step.ts` | New P3 | Does one step without the queue, for tests that are not about it |
| `support/accounts.ts` | New P1 | Creates signed-in test accounts |
| `support/own-databases.ts` | New P1 | Gives each test worker its own databases, topics and data folder, so files run side by side |
| `support/test-database.ts` | Changed P3 | Prepares the test database. Also prepares separate Kafka topics |
| `support/fake-mail-server.ts` | New P4 | Receives test emails, with and without encryption |
| `support/fake-stripe.ts` | New P7 | Imitates Stripe and signs its messages |

### `apps/web/`

The dashboard for users, and now the admin pages.

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `apps/web/package.json` | Changed P1 | Libraries. Adds `qrcode` |
| `apps/web/index.html` | Kept | Page of the dashboard |
| `apps/web/admin.html` | New P1 | Page of the admin area |
| `apps/web/vite.config.ts` | Changed P1 | Builds two separate pages |

#### `apps/web/src/`, `apps/web/src/app/`, `apps/web/src/lib/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `main.tsx` | Kept | Starts the dashboard |
| `admin.tsx` | New P1 | Starts the admin area |
| `app/App.tsx` | Changed P1, P5, P7 | Layout and navigation. Shows sign-in first, then the account menu. P5 adds the quick switch, P7 a notice when AI is paused |
| `app/ModelSwitch.tsx` | New P5 | Quick switch of provider and model in the header (PROV-5) |
| `app/vite-env.d.ts` | Kept | Types for the build tool |
| `lib/api.ts` | Kept | Calls the backend |
| `lib/drafts.ts` | Changed P1 | Unsaved edits. Cleared on sign-out, so the next person does not see them |
| `lib/use-form.ts` | Kept | Forms with checks |
| `lib/use-step.ts` | New P3 | Follows a step until its result is there |
| `lib/countries.ts` | Kept | Names of countries |
| `lib/dates.ts` | Kept | "3 days ago" |
| `lib/use-delayed.ts` | Kept | Waits until typing stops |

#### `apps/web/src/components/`

| File | State | Use |
| --- | --- | --- |
| `AnswerInput.tsx` | Kept | Input for one answer |
| `Field.tsx` | Kept | Label, hint and error |
| `IconButton.tsx` | Kept | Button with an icon |
| `Loading.tsx` | Kept | Loading and errors |
| `Pages.tsx` | Kept | Previous and next page |
| `Panel.tsx` | Kept | Section with a title |
| `SaveBar.tsx` | Kept | Save button with state |
| `TextField.tsx` | Kept | Text input |
| `StepProgress.tsx` | New P3 | Shows waiting, working or failed, with "Try again" |
| `AccountMenu.tsx` | New P1 | Name and signing out |
| `ConfirmPassword.tsx` | New P1 | Asks for the password before a sensitive action |

#### `apps/web/src/features/account/` (new)

| File | State | Use |
| --- | --- | --- |
| `AccountGate.tsx` | New P1 | Shows the sign-in pages until the account may use the area |
| `SignInPage.tsx` | New P1, changed P4 | Sign in, authenticator code, forgotten password. Also used by the admin area |
| `SetPasswordPage.tsx` | New P1, changed P4 | Sets a password, from a temporary one or a link |
| `AuthenticatorSetup.tsx` | New P1 | Picture to scan and first code |
| `AccountSection.tsx` | New P1, changed P4 | In Settings: email, password, sign out of all devices, delete account |
| `ExtensionSection.tsx` | New P1 | In Settings: code for the extension, and its connections |
| `account.queries.ts` | New P1, changed P4 | Requests for these |

#### `apps/web/src/features/admin/` (new)

| File | State | Use |
| --- | --- | --- |
| `AdminApp.tsx` | New P1, changed P3 to P5, P7 | Layout and navigation of the admin area, with a link to Grafana |
| `PasswordOnce.tsx` | New P1 | Shows a temporary password once |
| `UsersPage.tsx` | New P1, changed P4, P7 | List of accounts and their actions |
| `AddUser.tsx` | New P1, changed P4 | Creates a user or admin. P4 adds the two ways with email |
| `EmailPage.tsx` | New P4 | Mail server, test email, failed emails |
| `ProvidersPage.tsx` | New P5 | Shared keys, state, order and prices of models |
| `PlansPage.tsx` | New P7 | Plans, prices and allowances |
| `UsagePage.tsx` | New P5, changed P7 | Use per user |
| `ActivityPage.tsx` | New P4 | Activity record |
| `SystemPage.tsx` | New P3, changed P4 | Failed steps and "Try again". P4 adds limits for everyone |
| `admin.queries.ts` | New P1, changed P3 to P5, P7 | Requests of the admin area |

#### `apps/web/src/features/answer-help/` (new)

| File | State | Use |
| --- | --- | --- |
| `AnswerHelp.tsx` | New P6 | The panel "Help me answer" |
| `HelpVersions.tsx` | New P6 | Versions, side by side, with their evidence |
| `HelpModel.tsx` | New P6 | Choice of model for this answer |
| `answer-help.queries.ts` | New P6 | Requests for it |

#### `apps/web/src/features/plans/` (new)

| File | State | Use |
| --- | --- | --- |
| `PlansPage.tsx` | New P7 | The three plans, paying and managing |
| `AllowanceBar.tsx` | New P7 | What is left, a warning at 80%, date of renewal |
| `plans.queries.ts` | New P7 | Requests for them |

#### `apps/web/src/features/applications/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `Actions.tsx` | Kept | Approve, skip and other decisions |
| `Answers.tsx` | Changed P6 | Answers during review. Adds "Help me answer" when editing |
| `ApplicationView.tsx` | Changed P1, P5 | One application. Shows the versions it was made from, the AI model used, and warnings from the guardrails |
| `ApplicationsPage.tsx` | Kept | List of applications |
| `CoverLetter.tsx` | Kept | Shows and edits the letter |
| `ReviewPage.tsx` | Kept | One after another, with keyboard shortcuts |
| `StateLabel.tsx` | Kept | Shows a state |
| `WorkPanel.tsx` | Kept | Counts, pause, and why work waits |
| `applications.queries.ts` | Kept | Requests for applications |
| `states.ts` | Kept | Names of states and origins |

#### `apps/web/src/features/jobs/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `JobList.tsx` | Kept | Ranked list |
| `JobRow.tsx` | Kept | One job |
| `JobsPage.tsx` | Kept | The page |
| `PhraseList.tsx` | Kept | List of short phrases |
| `PlaceChoice.tsx` | Kept | Choice of places |
| `QueuePanel.tsx` | Kept | Queues jobs |
| `SearchPanel.tsx` | Kept | Titles, places and filters |
| `TitleChoice.tsx` | Changed P3 | Choice of titles. New suggestions arrive as a step |
| `jobs.queries.ts` | Changed P3 | Requests for jobs. Follows that step |

#### `apps/web/src/features/profile/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `EntryList.tsx` | Kept | List of roles or projects |
| `FactsSection.tsx` | Kept | Contact details |
| `LinesField.tsx` | Kept | One item per line |
| `ProfilePage.tsx` | Kept | The page |
| `ResumeSection.tsx` | Kept | The resume |
| `ResumeUpload.tsx` | Changed P3, P5 | Upload. Shows progress of the step, and says that allowed providers may receive the text, not only the chosen one |
| `profile.queries.ts` | Changed P3 | Requests for the profile. The upload returns a step |

#### `apps/web/src/features/questions/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `AnswerForm.tsx` | Changed P6 | Answers a question. Adds "Help me answer" |
| `QuestionsPage.tsx` | Changed P6 | The page. Adds "Suggest answers for all" |
| `questions.queries.ts` | Kept | Requests for questions |

#### `apps/web/src/features/settings/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `SettingsPage.tsx` | Changed P1, P5, P7 | The page. Adds account, extension and plan, and moves keys under Advanced |
| `AiSection.tsx` | Changed P5 | Choice of provider and model, which stays. Adds "Automatic", switching, and an on and off switch with state for each provider. The key form and custom address move |
| `AdvancedSection.tsx` | New P5 | Own keys and custom address, closed by default |
| `ApplicationSection.tsx` | Changed P1 | Limits. Workers and the job check move to the admin. Its outdated description is corrected |
| `KeyForm.tsx` | Changed P1, P5 | Enters an own key. Asks for the password, and no longer mentions `.env` |
| `ReuseSection.tsx` | Kept | Reuse of answers |
| `provider-names.ts` | Kept | Names of providers |
| `settings.queries.ts` | Changed P5 | Requests for settings. Adds the state of providers |

#### `apps/web/src/features/sources/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `AddCompany.tsx` | Changed P1 | Adds a company. Says that everyone can then use it |
| `SourcesPage.tsx` | Changed P1 | List of companies. The switch now counts only for this user, and the text no longer points to the schedule in Settings |
| `sources.queries.ts` | Kept | Requests for companies |

### `apps/extension/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `apps/extension/package.json` | Kept | Libraries |
| `build/build-extension.ts` | Kept | Builds the extension. It already has the storage permission it needs |
| `build/build-extension.test.ts` | Kept | Tests it |
| `build/main.ts` | Kept | Starts the build |
| `build/public-key.ts` | Kept | Fixes the extension's ID |
| `src/background/background.ts` | Kept | Talks to the backend |
| `src/background/pressed-tabs.ts` | Kept | Remembers where Submit was pressed |
| `src/content/content.tsx` | Kept | Places the panel on the page |
| `src/content/Panel.tsx` | Kept | The panel |
| `src/content/panel.css` | Kept | Its look |
| `src/content/watch-submission.ts` | Kept | Notices the confirmation |
| `src/lib/backend.ts` | Changed P1 | Address of the backend. Sends the extension's token with each request |
| `src/lib/connection.ts` | New P1 | Keeps the token in Chrome's storage, and forgets it when disconnected |
| `src/lib/env.d.ts` | Kept | Types for the build |
| `src/lib/messages.ts` | Kept | Messages between its parts |
| `src/popup/Popup.tsx` | Changed P1 | What waits for the user. Shows the connecting form if there is no token |
| `src/popup/Connect.tsx` | New P1 | Enters the code from the dashboard |
| `src/popup/index.html` | Kept | Page of the popup |
| `src/popup/main.tsx` | Kept | Starts the popup |
| `src/popup/popup.css` | Kept | Its look |

### `packages/contracts/`

Data formats shared by all apps.

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `packages/contracts/package.json` | Kept | Libraries |
| `src/index.ts` | Changed P1 to P7 | List of all contracts. Adds the new ones |
| `src/accounts/accounts.ts` | New P1, changed P4 | Accounts, signing in, passwords |
| `src/activity/activity.ts` | New P4 | Activity record |
| `src/email/email.ts` | New P4 | Mail server details, without the password |
| `src/steps/steps.ts` | New P3 | Kinds and statuses of steps |
| `src/providers/providers.ts` | New P5 | State of providers, models and shared keys |
| `src/answer-help/answer-help.ts` | New P6 | Requests and versions |
| `src/plans/plans.ts` | New P7 | Plans, subscriptions, allowance |
| `src/usage/usage.ts` | New P5, changed P7 | Counts for the admin |
| `src/ai/ai.ts` | Kept | Reuse of answers |
| `src/applications/applications.ts` | Changed P1, P5 | Applications. Adds the versions used, the saved answer behind an answer, the AI model and warnings |
| `src/events/events.ts` | Changed P1, P3, P5 to P7 | Live updates. Adds account, steps, providers, help and plan |
| `src/extension/extension.ts` | Changed P1 | Extension. Adds code and connections |
| `src/forms/forms.ts` | Kept | Fields of a form |
| `src/jobs/jobs.ts` | Kept | Jobs |
| `src/places/places.ts` | Kept | Places |
| `src/profile/profile.ts` | Changed P3 | Profile. The upload's reply becomes a step |
| `src/questions/questions.ts` | Changed P6 | Questions. Adds whether AI help is allowed |
| `src/search/search.ts` | Kept | Titles and filters |
| `src/settings/settings.ts` | Changed P1, P5 | Settings. Splits user and system settings. Adds "automatic", switching and switched-off providers |
| `src/sources/sources.ts` | Kept | Company boards |

### `packages/ui/`

| File | State | Use, and reason for the change |
| --- | --- | --- |
| `packages/ui/package.json` | Kept | Libraries |
| `src/index.ts` | Kept | What the package offers |
| `src/backend/api.ts` | Changed P1, P2 | Calls the backend. Can send a token, reports an ended session, and shows the tracing number with errors |
| `src/backend/query-client.ts` | Changed P1 | Loaded data. Emptied on sign-out |
| `src/backend/use-live-updates.ts` | Changed P1 | Live connection. Can use the extension's token, and stops trying after the session ended |
| `src/components/Button.tsx` | Kept | Button |
| `src/components/Notice.tsx` | Kept | Message |
| `src/styles/theme.css` | Kept | Colours and fonts |

### `packages/form-engine/`

Reads and fills forms. This change does not touch it.

| File | State | Use |
| --- | --- | --- |
| `packages/form-engine/package.json` | Kept | Libraries |
| `src/index.ts` | Kept | What the package offers |
| `src/fill/buttons.ts` | Kept | Yes and No buttons |
| `src/fill/checkbox.ts` | Kept | Single checkbox |
| `src/fill/choices.ts` | Kept | Groups of choices |
| `src/fill/combobox.ts` | Kept | Lists that open or search |
| `src/fill/file.ts` | Kept | Attaches files |
| `src/fill/fill-form.ts` | Kept | Fills all fields and reads them back |
| `src/fill/list.ts` | Kept | Options of open lists |
| `src/fill/select.ts` | Kept | Simple lists |
| `src/fill/set-value.ts` | Kept | Sets a value |
| `src/fill/text.ts` | Kept | Text fields |
| `src/fill/widget.ts` | Kept | Shared interface of field kinds |
| `src/outcome/pressed-form.ts` | Kept | Remembers the form before Submit |
| `src/outcome/read-outcome.ts` | Kept | Reads the result |
| `src/outcome/submit-button.ts` | Kept | Finds Submit and what blocks it |
| `src/page/elements.ts` | Kept | Visible elements |
| `src/page/text.ts` | Kept | Clean text |
| `src/page/wait.ts` | Kept | Waits for the page |
| `src/prepared/fill-prepared.ts` | Kept | Fills approved answers |
| `src/prepared/find-unfinished.ts` | Kept | What the user still has to do |
| `src/prepared/find-unfinished.test.ts` | Kept | Tests it |
| `src/scan/labels.ts` | Kept | Finds labels |
| `src/scan/read-form.ts` | Kept | Lists all fields |
| `src/scan/scan-form.ts` | Kept | Finds fields on the page |

### `tests/`

| File | State | Use |
| --- | --- | --- |
| `form-engine.test.ts` | Kept | Form engine in real Chrome |
| `volume/volume.test.ts` | New (MVP step 9) | 1,000 applications from start to end, against the local forms |
| `test-form/README.md` | Kept | About the local forms |
| `test-form/server.ts` | Kept | Serves them |
| `test-form/pages/ashby.tsx` | Kept | Ashby's style |
| `test-form/pages/greenhouse.tsx` | Kept | Greenhouse's style |
| `test-form/pages/lever.tsx` | Kept | Lever's style |
| `test-form/pages/page.tsx` | Kept | What they share |

## 6. Build order

Each part ends with working, tested software and a commit on `auth`. The next part follows without a stop, as the user asked. All tests run after every part, not only the new ones.

### P1. Accounts and ownership (ACC, OWN, SEC-1 to SEC-3, SEC-7, EXT-6)

1. Accounts, passwords, sessions, first admin from `.env`, authenticator codes.
2. The three access groups and the test that calls every endpoint.
3. Backup, owners on all records, and moving existing data.
4. The user's ID through every service and SQL function, one feature at a time.
5. Sign-in pages, a simple Users page, connecting the extension.

**Until P4 there is no email.** Accounts are created with a temporary password shown to the admin, and with the email check off.

**Done when** two users cannot reach each other's data, all existing data has its owner, and every endpoint refuses the wrong
visitor.

### P2. Traceability (OBS)

1. Tracing number, logger, measurements and the shared place for outgoing calls.
2. All existing `console` lines and outgoing calls move to them, which brings existing code up to section 7 of `STANDARDS.md`.
3. Containers, dashboards and alerts. **The memory in use is measured here** and noted in `STATUS.md`, before Kafka is added.

**Done when** one tracing number shows a whole request in Grafana, nothing personal is recorded, and the product works with
monitoring stopped.

### P3. Queue for AI work (STEP, NFR-10, QUE-5)

1. Steps, outbox and their rules, without Kafka.
2. Kafka with its four topics, the publisher and the consumer.
3. Large AI requests: resume upload and title suggestions first, because they are single steps.
4. Form work: preparing is split into its five steps, which connects forms and AI. Editing, answering and trying again enter the chain
   where section 3 says.
5. The refusal of network calls inside transactions.
6. The `ai-worker` container. Several are started with
   `docker compose --profile app up -d --scale ai-worker=3`.

**Done when** the spike test passes, stopping any part at any moment loses and repeats nothing, and simple requests stay as fast as
before while the queue is full.

### P4. Admin, email and limits (ADM, MAIL, SEC-4, SEC-5)

1. Email settings and sending as steps.
2. Invitations, temporary passwords by email, password links, the email check.
3. Rate limits. Activity and System pages. Disabling and deleting accounts.

**Done when** a user can be added in all three ways, and a repeated wrong sign-in is slowed down without locking out the user.

### P5. Providers and guardrails (PROV, GRD, SEC-6, SET-1)

1. Guardrails before and after each request.
2. Kinds of errors, tokens used, shared keys, order of models.
3. Parallel checks, choice and switching.
4. Settings, the quick switch, the pages AI providers and Usage.

**Done when** a stopped provider is replaced by the next allowed one, and a harmful advert changes nothing.

### P6. Help with answers (HELP)

1. Backend with versions, evidence and choice of model.
2. The panel in Questions and Review, and suggestions for all open questions.

**Done when** a question can be answered with another model without opening Settings.

### P7. Plans and payment (PLAN)

1. Prices per request, allowance and the free trial. The cost of one application is measured, so that the user can set the three
   prices and allowances.
2. Plans, Stripe's payment page, messages and customer pages.
3. Who pays for a request, and pausing when nobody does.

**Done when** all payment cases pass in test mode, and many workers cannot exceed an allowance.

### Finish

1. Every line of "Done when" in `intent.md`, and scenarios 14 to 20 of the specification, are checked and reported.
2. A review following `docs/REVIEW.md`, with a separate security pass over access, ownership and payment.
3. Documents are updated, `docs/IMPROVE.md` is followed, and one pull request to `main` is opened **after the user agrees to the
   push**. The user merges.

## 7. Testing

- **Rules** are tested without database or network, beside their code.
- **Integration tests** use real Postgres, Qdrant, Redis and Kafka with separate names, and imitated AI, mail and Stripe. Prometheus
  and Loki are used only by the tracing tests.
- **No outside contact.** Tests never send real email, take a payment, use a real AI provider or open a real employer's form.
- **By hand, with the user:** one small check per real AI provider, one test payment through the Stripe CLI, and one email through
  the user's mail server.
- **Speed.** Integration test files share one database and run one after another today. If the new files make this slow, each test
  worker gets its own database, so that they can run side by side.

## 8. Risks

| Risk | What we do |
| --- | --- |
| **Moving existing data goes wrong** | Backup required, counts compared, everything undone on a difference, tested with a copy of the old structure |
| **One SQL statement forgets the owner** | The user's ID is required by the types, links include the owner, and the ownership test covers every endpoint |
| **Not enough memory for seven containers** | Limits per container, measured in P2 before Kafka is added. If it is too much, monitoring can start on request instead, which the user decides |
| **Preparing changes its structure in P3** | Existing tests of preparing stay and must pass with the same expectations |
| **Opening forms more often** looks unusual to a job site or is slower | Fields are kept between steps, and today's limit of one application per company at a time stays |
| **A single large pull request** is hard to review | One or more commits per part, each tested, and `main` is merged into `auth` regularly |
| **Tracing records too much** | Only listed fields are accepted, and a test searches for made-up personal data |
| **Prices of AI models change** | The admin can change them, and the date of the last change is shown |
| **Stripe behaves differently from our imitation** | One real test payment in test mode before P7 is finished |
| **The first admin has only a password** | Accepted by the user. The admin area recommends turning on the authenticator code |

## 9. Not part of this change

As in "Out of scope" in `intent.md`: hosting and HTTPS, registering without an invitation, further roles, yearly plans, and running
on several computers. Ideas that come up during the build go to `STATUS.md`, one line each.

## 8. What the build changed

Where the finished code differs from the sections above, this list is right.

**P3 and P4**

- No `sent_emails` table. An email is a step, so the failed steps already show which emails did not go out.
- `sign-in-attempts.rules.ts` holds the pure decisions about locking. The dashboard's own files do not count towards the visitor limit.
- The test email of the admin page is sent directly, so that the admin sees the mail server's answer. `POST /email/confirm` is public,
  because the link may be opened in another browser.
- More admin endpoints: `users/:id/email-check` and `users/:id/delete`. More files: `delete-account.ts`, `LinkPage.tsx`,
  `AccessGiven.tsx`, `FailedSteps.tsx` and `monitoring/grafana/provisioning/alerting/contact.yml`.

**P5**

- Suspicious texts and the model that wrote something are read from `ai_use`, not from columns on applications.
- **A custom provider always belongs to the user who entered it.** `CUSTOM_AI_API_KEY` in `.env` is no longer used, because a shared
  key would be sent to an address that any user can enter. Addresses inside the local network need the admin's permission in System.
- There is one more kind of error, "request", for a request that one provider refuses. Another provider is tried, but the first is not
  marked as failing.
- A reply that cannot be used is asked for once more from the same provider. Then the step fails, or the questions go to the user.
- More files: `cost.ts`, `starting-models.ts`, `ConnectionTest.tsx`, `ProviderCondition.tsx`.

**P6**

- Versions are read with `GET /questions/:id/help` and `GET /applications/:id/help`, so there is no `GET /help/:id`.
- Fields that only the user may answer are listed in `noHelpFor` of an application, so the button is not shown there.

**P7**

- **An amount is set aside for each request, not for each step.** It is the highest cost the request can have, so the limit holds
  without guessing what a step will need. It lives in `allowance_reservations` and is released after 10 minutes if a worker stops.
- `request-guard.ts` needs no exception. Stripe's messages have no Origin header, so the guard already lets them through, and the
  signature decides. They are left out of the visitor limit.
- `plan_prices` remembers which price at Stripe belongs to which plan and allowance, so existing subscriptions keep both.
- A month may be used for 3 hours longer than paid, because Stripe charges the next one about an hour after the month ends.
- The three plans exist from the start with proposed prices and allowances, but are not offered until the admin switches them on.
- A trial or plan that is almost used up can be too small for the largest requests to the best model. The next model that fits is
  used then, also a smaller one of the same provider (`withSpareModels`), and work waits only if none does.
- While Stripe does not answer, steps wait like those without a provider. Only a request that Stripe refuses fails.
- `subscription.rules.ts` decides which changes at Stripe go into the activity record.
- More files: `PausedNotice.tsx`, `integrations/stripe/stripe.ts` also cancels subscriptions of deleted accounts.
