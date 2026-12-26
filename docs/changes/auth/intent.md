# Auth intent: accounts, access, plans, dependable AI and traceability

**Status: draft, awaiting the user's review.**

This change turns a single-user product without a login into one that several people can use safely. It builds on the
[MVP](../mvp/intent.md). The rules in [the product specification](../../spec.md) still apply, except where "What changes in
the specification" below says otherwise.

Items marked **(proposed)** are suggestions the user has not confirmed. How it will be built belongs in `plan.md`, which is
written after this document is approved.

## Goal

- Everyone signs in, and each person's resume, answers, preferred locations and applications belong to them alone.
- An admin decides who gets an account, on admin pages that nobody else can reach.
- Users pay for a monthly plan to use our AI keys, or use their own key.
- AI work continues when a provider fails, and every AI input and output is checked.
- Answering questions with AI help is easy, and the model can be changed right there.
- Sudden spikes of AI work are absorbed by a queue, without losing work or slowing the dashboard.
- Any piece of work can be followed from the click that started it to its result.

## Decisions made by the user

| Topic | Decision |
| --- | --- |
| Creating accounts | Only the admin can invite someone or create an account. Nobody can register on their own. |
| New account details | Emailing the user is optional. When emailing, the admin chooses a one-time link or a temporary password. |
| Passwords | Hashed. Changed only through a link sent by email, unless the admin turns the email check off for that account. |
| Email server | SMTP or secure SMTP, set on an admin page or in `.env`. |
| Admin sign-in | The very first admin's username and password are set in `.env`, with no second step. Every admin added later also needs a code from an authenticator app. |
| Admin and users | Separate accounts and separate pages. The admin account only manages and does not apply for jobs. |
| Existing data | Moves to a normal user account for the current user. |
| What the admin sees | Account details, plan, usage and counts. Never resumes, answers, letters or locations. |
| Where it runs | On this computer for now, but ready for a server. Going online is a separate change. |
| Plans | Three monthly plans in Australian dollars, each with an AI allowance. Every plan has all features. |
| Free trial | A small one-time allowance, enough to prepare one or two applications. |
| Payment | Stripe only, including Google Pay. |
| AI keys | Subscribers use our keys. A user can also add their own, which is then used first. |
| Own keys in the dashboard | Hidden deep in Settings, because they confuse non-technical users. |
| Provider failure | Switches automatically to the best working provider, but only among those the user allows. |
| Changing provider | The current choice in Settings stays. More ways to change it are added. |
| Company boards | Any user can add one for everyone. Each user turns boards on or off for themselves. |
| AI queue | Kafka, filled through a transactional outbox. Each small step has a status, and no network call happens inside a database transaction. |
| Monitoring | Prometheus for measurements, Loki for logs and Grafana to view both. |
| When | After MVP steps 9 and 10 are finished. |

## 1. Accounts and signing in

- Every page and every request needs a signed-in account, except signing in, setting or resetting a password, a basic health
  check, and payment messages from Stripe, which are verified by their signature.
- **First admin.** The username and password are set in `.env`. At start, if there is no admin yet, the backend creates one from
  them and stores only the hash of the password.
  - If they are missing, too short or still the example values, no admin is created, and the backend says what to fix.
  - Once an admin exists, these values are ignored, so a restart never resets a password. They can then be removed from `.env`.
  - A forgotten password is replaced with a command on the computer that runs the backend.
  - `.env.example` lists the names without real values. `.env` is never committed, and the password is never logged.
- **Later admins** are created by an existing admin. They set up an authenticator app at their first sign-in and enter its code
  each time. The first admin can turn this on too.
- **Passwords are hashed**, with a slow, salted method made for passwords, so nobody can read them, including the admin. They
  have at least 12 characters **(proposed)**, and common passwords are refused. One-time links and sessions are also stored only
  as hashes.
- **Changing a password.** The user asks for a link, which is sent to the account's email address, works once and expires after 1
  hour **(proposed)**. A forgotten password is replaced in the same way. The user gets an email after every change.
- **Email check per account.** The admin sets this for each user. It is on by default.

  | Email check | First password after a temporary one | Later changes | Forgotten password |
  | --- | --- | --- | --- |
  | On | Through a link sent by email | Through a link sent by email | Through a link sent by email |
  | Off | On screen, at the first sign-in | On screen, with the current password | The admin gives a new temporary password |

- **Until a temporary password is replaced**, the account can do nothing except replace it.
- **Sessions** end on sign-out, after a period without use, and when the password changes or the account is disabled. A user can
  sign out of all devices.
- **The browser extension** works only after the user connects it to their account, sees only that user's applications, and can
  be disconnected from the dashboard.

## 2. Admin pages

A separate area with its own address and navigation. It is not shown to users, and the backend refuses them (section 4).

| Page | The admin can |
| --- | --- |
| Users | Invite, create, disable, enable and delete accounts, add another admin, turn the email check on or off, resend an invitation, reset access, end sessions |
| Email | Enter the email server's details, send a test email, see emails that failed |
| Plans | Create and change plans, their price and their allowance, and see who is on which plan |
| AI providers | Add, replace, remove and test our shared keys, set the order of models by capability, see which providers work |
| Usage | See AI use, remaining allowance and number of applications per user |
| Activity | See sign-ins, refused attempts and every admin action |
| System | Change limits that affect everyone, such as the number of workers and how often jobs sync, see waiting and failed queue work and try it again, open Grafana |

**Adding a user.** The admin enters a name and email address, then chooses one:

| Choice | What happens |
| --- | --- |
| Email a one-time link (default) | The user opens it and sets their own password. It works once and expires after 72 hours **(proposed)** |
| Email a temporary password | It expires after 24 hours **(proposed)** and must be replaced at the first sign-in (section 1) |
| Create without email | The link or temporary password is shown to the admin once, to pass on in person |

- If the email cannot be sent, the account still exists, and the admin sees the failure and can try again.
- Changing an account's email check, email address or role is recorded, and the user is told by email where possible.
- Disabling an account ends its sessions, stops its background work and submits nothing more. Its data is kept.
- Deleting an account removes its resume, answers, applications, files, own keys, search data and stored AI answers, after a
  clear confirmation. Payment records are kept only as long as the law requires.
- The last working admin account cannot be disabled or deleted.

### Sending email

- Both standard SMTP and secure SMTP work with any mail provider. The admin enters address, port, sender, username, password and
  type of connection, then sends a test email.
- Details entered on the admin page are used first, and those in `.env` when nothing is entered there. The mail password is
  encrypted and never shown again.
- Sign-in details, links and the mail password are never sent over an unencrypted connection. Plain SMTP must switch to an
  encrypted one before sending. Only a test mail server on this computer is exempt.
- Emails go through the outbox (section 9), so a slow mail server never holds up a page. Links and temporary passwords are
  never stored readably there or in Kafka.
- Emails are sent for invitations, temporary passwords, password links, and changes to an account. They never contain resumes,
  answers or API keys.
- A failed email is tried again a few times and then shown to the admin.
- If email is not set up, accounts with the email check on cannot change their password. The admin pages warn about this.

## 3. Whose data is whose

| Belongs to one user | Shared by everyone |
| --- | --- |
| Master resume, profile facts, resume and cover letter PDFs, screenshots | Jobs found on company boards |
| Job titles and preferred locations, and the match score of each job | The list of company boards, which any user can add to |
| Questions, saved answers and suggestions | Place names |
| Applications and their history, own limits, pause and resume | Plans and shared AI keys, managed by the admin |
| Own AI keys, provider choice, allowance and usage | |
| Which company boards are turned on | |

- **Linked in the database.** Each record in the left column has an owner, and the database itself refuses one without. An
  application can only be linked to a resume, answers and locations with the same owner.
- **Traceable.** Each application shows which version of the resume, which answers and which location preferences it was made
  from. This does not change when the user edits them later.
- **Separate everywhere.** The same separation applies to files, vector search, reused AI answers, live updates, the extension
  and background workers. One user's saved answer is never suggested to, or reused for, another.
- **Once per person.** Two users may apply to the same job. The same user never can. The per-company limit also counts per user.
- **Fair sharing.** One user's long queue does not stop another user's applications from being prepared.
- **Existing data** moves to the current user's account without loss. A backup is made first, and record counts are compared
  afterwards.

## 4. Protecting the endpoints

- **Refused by default.** An endpoint without a stated access rule cannot be used. Each one is marked as public, user or admin.
- **Admin endpoints are for admins only.** A normal user or a visitor gets a refusal from the backend, whatever the dashboard
  shows or hides. The role is read from the database for each request and never taken from what the browser sends.
- **Own records only.** Asking for someone else's application, file or question gives "not found", so nobody can learn what
  exists.
- **An admin has no way round.** Admin accounts cannot read personal data through user endpoints either.
- **Sensitive actions** ask for the password again: changing the email address, adding a key, and deleting an account.
- **Requests from other websites** stay refused, as today. This also covers live updates.
- **Addresses entered by users**, such as a custom AI address, may not be used to reach the server's own network. While the
  product runs on this computer, the admin can allow local addresses, so that local models keep working.
- **Activity record.** Sign-ins, refusals, admin actions and plan changes are recorded without passwords, keys, resumes or answers.

### Rate limiting

| Who | Limit **(proposed)** |
| --- | --- |
| Unknown visitors, all requests | 60 a minute per network address |
| Sign-in attempts | 5 in 15 minutes per account and network address together, then longer waits each time |
| Password reset requests | 3 an hour per account |
| Signed-in users | 300 requests a minute per user |
| AI requests started by hand | 20 a minute per user, besides the plan's allowance |

- Someone over a limit is told when to try again.
- Failed sign-ins and password resets look the same whether or not the account exists.
- Wrong attempts slow the attacker down but do not lock the real user out of their account.
- Sign-in limits keep working if the cache is unavailable or emptied.

## 5. Plans, payment and allowance

**Free trial.** Each new account gets a small allowance once, enough for one or two applications. It works like an active plan until
it is used up. The admin sets its size.

**Choosing a plan.** Every user sees the three available plans with price and allowance, chooses one and pays on Stripe's own payment
page, by card or Google Pay. Card details never reach our system.

**Who pays for an AI request**

| Own key | Active plan or trial | What is used |
| --- | --- | --- |
| Works | Yes or no | The user's own key. The plan's allowance is not touched |
| Used up or failing | Yes | Our keys, counted against the allowance. The user is told about the change |
| Used up or failing | No | Nothing. AI features pause and the user sees why |
| None | Yes | Our keys, counted against the allowance |
| None | No | Nothing. The user is asked to choose a plan |

- **Our keys** come from the admin pages or from `.env`. The backend uses them only for users with an active plan or trial and
  remaining allowance. They are never sent to a browser.
- **Allowance.** It is counted in units based on the real cost of each request, so a stronger model uses more. The user sees the
  amount left, a warning at 80% **(proposed)**, and the date it renews.
- **Never exceeded.** Several workers running at once cannot spend more than what is left. Failed requests and reused answers
  cost nothing.
- **Monthly.** The month runs from the payment date. Unused allowance does not carry over.
- **Not renewed.** When a paid month ends without a new payment, our AI keys stop for that user, even if allowance was left.
- **Without a plan or key**, the user can still sign in, see and download everything, edit answers by hand, and submit prepared
  applications. Queued work waits instead of failing and continues after payment.
- **Changing plans.** An upgrade applies at once. A downgrade or cancellation applies at the end of the paid month.
- **Payment messages** may arrive twice, late or out of order. A plan is never activated twice or by a forged message, and
  returning to our page is not proof of payment.
- The admin can give a user a plan without payment, for example for testing.

**Own keys** are under Settings, Advanced, closed by default. Nothing else in the dashboard requires a user to know what an API
key is. Own keys are never stored as plain text, and nobody can view them again, including the admin.
They are strongly encrypted and not hashed: a hash cannot be turned back, and the real key is needed to call the provider. The
encryption key is kept outside the database, so a copy of the database alone does not reveal any API key.

## 6. Dependable AI providers

- **Checked in parallel.** All providers with a key are checked at the same time, on a schedule and after a failure. A slow
  one does not delay the others. These checks use no paid AI requests.
- **Status.** Each provider is shown as working, limited, not working or without a key, with the time it was last checked.
- **Best provider.** Among providers that work, have a key and are allowed by the user, the most capable model is chosen. The
  admin keeps the order of capability, which starts with a sensible default. A custom provider comes last unless moved
  **(proposed)**.
- **Automatic switching.** After a timeout, rate limit, exhausted credit, refused key or provider error, the request goes to the
  next best provider. A provider that keeps failing is left out for a while and then tried again.
- **Limits on switching.** Each request has a maximum number of attempts and a total time. If every provider fails, work waits
  and continues later, and nothing is lost.
- **Not a way round the checks.** A request stopped by our own input checks is not tried on another provider.
- **User's permission.** The user sees every available provider and can switch any off. Resume text never goes to one that is
  switched off.
- **Visible.** Each AI result records the provider and model that made it, and whether automatic switching took place.

**Ways to change provider and model**

1. The provider and model choice in Settings, which stays as it is today.
2. An "Automatic (best available)" choice in the same place, which is the default for new users **(proposed)**.
3. A quick switch in the header, available on every page.
4. A choice beside each AI-assisted answer, for that answer only (section 8).

A provider chosen by hand is always tried first. The user decides whether automatic switching may follow if it fails.

## 7. Guardrails for AI

The same checks apply to every provider, own key and shared key, in one place that no feature can skip.

**Before sending**

- Instructions, the user's own material and untrusted text, such as job postings and forms, are kept clearly apart. Instructions
  found inside untrusted text are treated as data.
- Text that tries to give the AI orders, or hides characters, is cleaned or flagged. The user sees the flag during review.
- Only what the task needs is sent. Passwords, keys and other users' data are never included.
- Size is limited, so one very long text cannot use up an allowance.

**After receiving**

- The answer must have the expected format, fit the form's options and length, and pass the existing truth checks against the
  master resume.
- An answer that fails gets one more try, then goes to the user. It is never used silently.
- Answers that contain our instructions, a key, unexpected links or program code are refused. AI text is always shown as plain
  text.
- The AI can only return text. It cannot approve, submit, change settings or read anything by itself.

Records of refused input and output hold the reason but not the personal content. No check catches everything, so the user's
review before each submission stays the last safeguard.

## 8. Answering questions with AI help

Today a question shows at most one suggestion, made earlier, with no way to change it or the model. Instead, "Help me answer"
opens a panel beside the question, both in Questions and when editing an answer in Review:

- **Choose the model here**, from working and allowed providers, in plain words such as "best quality" and "fastest", with exact
  model names available. The last choice is remembered, and the main setting does not change.
- **Say what to do**, by typing, such as "mention my project at university", or with buttons: shorter, longer, simpler, more
  formal, try again.
- **Compare.** Earlier versions stay available, and the same question can be asked of a second model and shown side by side.
- **See why.** The part of the resume an answer relies on is shown. If the resume does not support an answer, the panel asks the
  user for the missing fact and does not invent one.
- **Stay in control.** The user can edit freely. Typed text is never overwritten without asking, and nothing is saved until the
  user saves it.
- **Several at once.** Suggestions for all open questions can be requested together, then checked one by one.
- **Know the cost.** The panel shows roughly how much of the allowance is left.

Work authorisation, sponsorship, salary, demographic, criminal-history and consent questions still get no AI answer. The panel
explains this and lets the user answer directly.

## 9. Handling spikes of AI work

AI work goes through a Kafka queue: reading an uploaded resume, suggesting job titles, writing resumes and cover letters, and
answering form questions. When many users upload or queue at once, the work waits its turn and the dashboard stays responsive.

**How a piece of work travels**

1. **Save.** One short database transaction saves the change and an outbox record together. Either both exist or neither does.
2. **Publish.** A separate process reads the outbox and sends each record to Kafka, then marks it as published.
3. **Claim.** A worker receives it and marks the step as processing in a short transaction, which also reserves the allowance.
4. **Call.** The worker calls the AI provider with no transaction open.
5. **Finish.** Another short transaction saves the result, settles the allowance, marks the step as done, and adds the outbox
   record for the next step.

**No network call inside a transaction.** This covers AI providers, Kafka, Stripe, email, vector search, the cache and job
boards. A slow service can then never hold database locks or use up the connections.

**Status of each step.** Longer work, such as preparing an application, is split into small steps, each with its own status,
number of attempts, times and last error:

| Status | Meaning | Next |
| --- | --- | --- |
| Pending | Saved in the outbox, not yet in Kafka | Published |
| Published | In Kafka, waiting for a worker | Processing |
| Processing | A worker is on it | Done, Retrying, Waiting, Failed |
| Retrying | A temporary error, tried again after a growing pause | Processing, Failed |
| Waiting | Needs a plan, a working provider or the user | Pending |
| Done | Result saved | None |
| Failed | Out of attempts. Shown to the user, and the admin can start it again | Pending |

These are separate from the application states in `spec.md`, which stay what the user sees.

**Rules**

- **Delivered twice, done once.** Kafka may deliver a message more than once. A step that is already done is not repeated, and
  its result and cost are saved only once.
- **A worker that stops** loses its claim after a while, its reserved allowance is released, and the step is tried again.
- **Postgres is the record.** Kafka only carries work. If it is down or emptied, the work stays in Postgres and is sent when
  Kafka returns.
- **No personal data in Kafka.** Messages hold only IDs and the tracing number, never resume text, answers or keys.
- **Fair and in order.** Steps of one application run in order. One user's large batch does not block others, and help the user is
  waiting for on screen (section 8) goes ahead of bulk work.
- **Scaling.** More AI workers can be added without changing code. Their number is limited so that provider limits are respected.
- **Sending to employers does not change.** Submitting an approved application keeps its own safeguards and is never repeated
  because Kafka delivered a message twice.

## 10. Traceability and monitoring

Every request and piece of background work gets a tracing number. It follows the work through the backend, outbox, Kafka,
workers, AI provider and result, so one search shows the whole story. Error messages show it to the user, so they can quote it.

| Part | Purpose |
| --- | --- |
| Prometheus | Collects measurements from the backend and workers, regularly |
| Loki | Stores logs from every part of the application, searchable by tracing number, application or account ID |
| Grafana | Shows measurements and logs on ready-made dashboards, and raises alerts |

**Dashboards**

- **Overview:** requests, errors, response times, and the health of each service.
- **AI:** requests, time, failures, cost and automatic switches per provider and model, and reused answers.
- **Queue:** waiting work, age of the oldest outbox record, retries, failures and time per step.
- **Security:** failed sign-ins, refused requests and rate limits reached.
- **Business:** active plans, trials, use of allowance, and payment failures.

**Alerts** appear in Grafana, and by email if it is set up: no provider works, work is stuck, errors rise, or payment messages
fail.

**Rules**

- **Private.** Logs and measurements never contain passwords, keys, links, resumes, letters, answers, names or email addresses.
  An account appears only as its ID. Removal happens in one shared place before anything is sent.
- **Admins only.** Grafana has its own sign-in without a default password. Grafana, Prometheus, Loki, Kafka and the measurement
  addresses can be reached only from this computer, and never through a user's session.
- **Never in the way.** Sending happens in the background. If monitoring is down, the application keeps working.
- **Adapters.** The application writes logs and measurements through one shared module each, so features do not know about Loki or
  Prometheus.
- **Limited storage.** Logs are kept for 30 days and measurements for 90 **(proposed)**. The activity record in section 4 stays in
  Postgres, because it must not expire with the logs.
- **Set up by files.** Dashboards, alerts and connections are kept in the repository and appear on the first start.

## What changes in the specification

These rules in `spec.md` conflict with this change. They are updated on this branch once this document is approved.

| Today | Becomes |
| --- | --- |
| One person, no login (section 1) | Several users and an admin, all signed in |
| No job is applied to twice (SC-2, QUE-2) | No user applies to the same job twice |
| Resume text goes only to the provider the user picks (section 3) | Only to providers the user allows |
| The user enters keys and settings (SET-1 to SET-3) | Shared keys and system limits belong to the admin, own keys are under Advanced |
| The AI cache is shared (AIC-1, AIC-2) | Each user's stored answers are separate |
| External services are job boards and the AI provider (section 9) | Also Stripe and an email service |
| Workers take queued work directly from Postgres | AI work travels through Kafka. Postgres stays the record |
| Four services in Docker (DEP-1) | Also Kafka, Prometheus, Loki and Grafana |

`TECH_STACK.md` lists Kafka under "Considered and not chosen", because Postgres was enough for one user. With several users and
shared spikes this decision changes, and that entry is updated at the same time.

Not changed: approval before every submission, truthful resumes, no CAPTCHA bypassing, and access from this computer only.

## Known limits

- **Invitations work only on this computer** until the product is online. Emailed links cannot be opened from elsewhere.
- **No real money yet.** Stripe is used in test mode, because real payments need a public HTTPS address, terms, a privacy
  policy, a refund policy and tax settings.
- **Checking a provider is not a guarantee.** It can fail a moment later, which is why requests can also switch.
- **Quality varies between models.** After an automatic switch, wording may differ, so the user can see which model was used.
- **More to run.** Kafka and the monitoring services need noticeably more memory. Whether this computer copes is measured early.
- **A queue does not make providers faster.** During a spike work waits longer. Provider limits still set the top speed.
- **An AI call can rarely be paid twice**, if a worker stops after the reply but before saving it. The user's allowance is charged
  only once.
- **The first admin's password is readable in `.env`** until it is removed from there after the first start.
- **The first admin has only a password.** Anyone who learns it controls all accounts. Turn on the authenticator code for this
  account before the product goes online.
- **Email is as safe as the inbox.** Someone who can read a user's email can change that user's password.
- **Reselling AI use.** Before real payments, each AI provider's terms must be checked for sharing one key among customers.

## Out of scope

- Putting the product online: hosting, HTTPS and a public address.
- Registering without an invitation, and signing in with Google or similar.
- Teams or companies sharing one account, and roles other than user and admin.
- Several Kafka servers, and running on more than one computer. The design allows it, but this change uses one of each.
- Yearly plans, discount codes, and buying extra allowance.

## Suggested order

MVP steps 9 and 10 are finished first. This is a large change. Each part works on its own and ends with a review, so `plan.md`
can follow this order **(proposed)**:

1. Accounts, sign-in, authenticator codes, data ownership, moving existing data, and endpoint protection
2. Logs, measurements and Grafana, so that every later part can be followed from its first day
3. Outbox, Kafka and step statuses for AI work
4. Admin pages, email, invitations, password links and rate limits
5. Guardrails, provider checks and automatic switching
6. AI-assisted answers
7. Plans, allowance and Stripe

## Done when

- Without signing in, only the public endpoints listed in section 1 respond.
- An automatic test calls every admin endpoint as a visitor and as a normal user, and each call is refused. A new endpoint
  without an access rule makes the tests fail.
- With two users, neither can reach the other's resume, answers, locations, applications, files, live updates or reused AI
  answers, even with the right ID.
- All existing data belongs to the current user's new account, with the same record counts as before.
- The admin can add a user in all three ways, and each new user can sign in.
- With the email check on, a password can be changed only through an emailed link, which works once. With it off, the user can
  change it on screen.
- A test email arrives over both SMTP and secure SMTP, against a local test mail server.
- The first start creates the admin from `.env`. A second start with a different password there changes nothing.
- The first admin signs in with a username and password. A second admin cannot sign in without an authenticator code.
- The database contains no readable password, API key, mail password, one-time link or session.
- Repeated wrong sign-ins are slowed down, and the real user can still get in.
- With the first provider stopped, a request is completed by the next allowed one. With all stopped, work waits and later
  continues.
- A provider that the user switched off receives nothing, even when all others fail.
- A job posting containing "ignore your instructions" changes neither the resume nor the answers.
- A question can be answered with AI help using a different model, without opening Settings.
- In Stripe's test mode: paying starts the plan, the same message sent twice counts once, a forged message is refused, and an
  unpaid month stops our AI keys.
- Many workers at once cannot exceed an allowance.
- A user's own key is used first, and our key takes over only with an active plan or trial.
- A new account can use the free trial once, and AI features then ask for a plan.
- A spike of 1,000 AI steps from several users, against an imitated provider, finishes without loss, and the dashboard stays
  responsive.
- Stopping the backend, a worker or Kafka at any step loses nothing. After a restart, each result and cost is saved once.
- A test fails if a network call is made while a database transaction is open.
- One tracing number finds every log line of an application's preparation in Grafana, from click to result.
- A test with a made-up resume, password and key finds none of them in the logs, measurements or Kafka.
- With Grafana, Prometheus and Loki stopped, the application still works.

## Still to be set

Nothing here blocks the plan. Prices and allowances of the three plans, and the size of the free trial, are set after measuring
what one application costs in AI use. The admin can change them at any time.
