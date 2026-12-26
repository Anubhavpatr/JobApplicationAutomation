# Product specification: automated job applications

**Status: draft, awaiting the user's review.**

Why the product exists, what it does, and the rules it must always follow. It is shared by every change. Each change,
such as the MVP, delivers part of it and has its own folder in `changes/`. Technologies are in
[TECH_STACK.md](TECH_STACK.md), and code rules in [STANDARDS.md](STANDARDS.md).

Requirements have IDs so that changes, plans and tests can refer to them. Items marked **(proposed)** are
suggestions the user has not confirmed.

Only what is built, or covered by a change's `intent.md`, belongs here. Ideas for later are in [STATUS.md](STATUS.md).

**Changes so far**

| Change | Covers | Details |
| --- | --- | --- |
| MVP, the basic version | Everything not listed for Auth | [intent](changes/mvp/intent.md), [plan](changes/mvp/plan.md) |
| Auth | Accounts, ownership of data, admin pages, plans, provider switching, guardrails, AI help, AI queue and monitoring: ACC, OWN, SEC, ADM, MAIL, PLAN, PROV, GRD, HELP, STEP, OBS, and the parts of other sections that depend on them | [intent](changes/auth/intent.md), [plan](changes/auth/plan.md) |

## Problem statement

Applying for jobs well takes a lot of repeated work. For every job, the applicant has to find it, judge
whether it fits, adapt a resume, write a cover letter, retype the same details into another form, and answer
questions they have answered many times before. Tracking what was sent, and what still needs attention, is
more work again.

This forces a choice between two poor options:

- **Few, careful applications**, which limits the chances of getting an interview.
- **Many, generic applications**, which match each job poorly and are easy to reject.

Tools that automate everything bring new risks: invented experience, wrong answers, duplicate applications,
and applications sent without the applicant seeing them.

**The product must let each person apply to many suitable jobs quickly, with a resume and cover letter made for
each job, while every claim stays true and the person stays in control of what is sent.**

## Success criteria

The product succeeds if all of these hold. Numbers marked **(proposed)** need the user's confirmation.

**Always, with no exceptions**

- **SC-1** No application is sent without the user's approval.
- **SC-2** No user applies to the same job twice.
- **SC-3** No resume or cover letter contains a claim the master resume does not support.
- **SC-4** Every prepared application has its own resume PDF and cover letter PDF, created by the backend.
- **SC-11** No user can see or use another user's data.

**Speed and effort**

- **SC-5** A queue of 1,000 applications is processed without losing any or needing a restart.
- **SC-6** Reviewing a prepared application takes under 1 minute on average **(proposed)**.
- **SC-7** After the first 50 applications, at least 90% of required questions are answered without asking the
  user **(proposed)**.
- **SC-8** At least 70% of approved applications are submitted without the user finishing them by hand
  **(proposed)**. CAPTCHAs may prevent this, so revise it after the first 20 real applications.

**Quality and tracking**

- **SC-9** The user approves at least 80% of tailored resumes and cover letters without editing them
  **(proposed)**.
- **SC-10** The dashboard shows the current state of every application and exactly what was sent.

Interview and offer rates are worth tracking, but they depend on too much outside the product to be a pass or
fail measure.

## 1. Users and parts

Everyone signs in. There are two kinds of account, and nobody can register on their own:

- **User:** applies for jobs. Sees only their own data.
- **Admin:** manages accounts, plans, shared AI keys and the system. Does not apply for jobs and cannot see users' personal data.

The product runs on one computer. Putting it online is a separate change.

| Part | Purpose |
| --- | --- |
| Backend | Finds jobs, prepares and submits applications, stores everything |
| Dashboard | Where the user sets up, reviews, answers and tracks |
| Admin pages | Where the admin manages accounts, plans, shared keys, email and limits |
| Browser extension | Fills forms in the user's own Chrome, and shows what is waiting |
| Postgres | Main record of jobs, applications, questions, answers and settings |
| Vector database | Finds similar questions, relevant resume passages, matching jobs and reusable AI answers |
| Cache | Keeps recent AI answers so the same work is not paid for twice |
| Queue | Carries AI work to the workers, so that sudden spikes are absorbed |
| Monitoring | Collects logs and measurements, so that any piece of work can be followed |

## 2. Main journeys

**Getting an account.** The admin creates an account and sends a one-time link or temporary password, or passes it on in person.
The user sets a password and signs in.

**First-time setup.** Start with the free trial, choose a plan, or add an own AI key under Advanced. Upload a resume and correct
what was read from it. Set job preferences. Jobs then sync and are ranked.

**Applying in bulk.** Choose "queue the best N". Workers prepare applications in parallel. Answer any new
questions. Review the prepared applications one after another and approve. Watch the results arrive.

**Answering a question.** A question appears live in the dashboard. The user answers once,
and every application waiting only for that answer continues without further action.

**Getting AI help with an answer.** The user opens "Help me answer" beside a question, picks a model, says what to change,
compares versions and saves the one they want.

**Finishing by hand.** An application needs the user, for example because of a CAPTCHA. The user opens it
in Chrome, the extension fills it in, and the user checks it, solves the CAPTCHA and presses Submit.

## 3. Rules that must hold

- **Truthful resumes and cover letters.** Tailoring may reorder, select and reword. It may not add employers, titles,
  dates, numbers or skills that are not in the master resume. Cover letters follow the same limits when
  describing the user. Code enforces this, not only the prompt.
  Skills a job wants but the resume lacks are shown to the user, who can add them if they are true.
- **No surprise submissions.** Nothing is submitted without the user's approval.
- **Files stay local until approval.** Preparing a form does not upload the resume or cover letter.
- **Each user's data is their own.** Nobody else can see or use it, including the admin and other users' AI requests.
- **Refused by default.** Every endpoint is marked as public, user or admin, and the backend enforces it.
- **Never submit twice.** If the outcome of a submission is unclear, it is marked "Check result" and is
  not retried automatically.
- **No CAPTCHA bypassing** and no disguising the browser. Those go to the user.
- **Local and private.** Services can be reached from this computer only (127.0.0.1), also when they run in Docker. API keys are encrypted at rest and never sent
  back to the dashboard. Passwords are stored only as hashes. Resume text is sent only to AI providers the user allows.
- **No personal data or secrets in logs, measurements or queue messages.** They hold IDs only.
- **No network call inside a database transaction.**

## 4. How an answer is chosen

Only the user's own profile, answers and resume are used. In order; the first one that applies wins:

1. **Profile fact**: name, email, phone, links, location.
2. **Saved answer**: the same question answered before (Postgres).
3. **Similar answer**: cosine search over past questions (Qdrant). The numbers, negations and places
   must agree, and the AI must confirm both questions mean the same thing.
4. **Resume**: the AI answers from retrieved resume passages and must quote its evidence. The quote is
   checked against the resume; no match means the answer is discarded.
5. **Draft**: open-ended questions ("Why this company?") get a draft that is always flagged for review.
6. **Ask the user.**

Work authorisation, sponsorship, salary, demographic, criminal-history, and consent questions are
never answered by the AI. They come only from the user. Work-authorisation answers are remembered per
country, because the right answer changes with the job's location.

## 5. Functional requirements

### Accounts and signing in

- **ACC-1** Every request needs a signed-in account, except signing in, setting or resetting a password, a basic health check, and
  payment messages, which are verified by their signature.
- **ACC-2** If there is no admin at start, one is created from the username and password in `.env`. Missing, weak or example values
  create none, and the backend says why. Once an admin exists, the values are ignored. A forgotten first-admin password is
  replaced with a command on the computer that runs the backend.
- **ACC-3** The first admin signs in with a password only, and can turn on an authenticator code. Later admins always need the code.
- **ACC-4** Passwords, one-time links and sessions are stored only as hashes. Passwords have at least 12 characters
  **(proposed)**, and common ones are refused.
- **ACC-5** A password is changed or replaced through a link sent to the account's email address. It works once and expires after
  1 hour **(proposed)**. The admin can turn this email check off for an account, which then changes its password on screen with the
  current one, and gets a temporary password from the admin if it is forgotten.
- **ACC-6** An account with a temporary password can do nothing except replace it.
- **ACC-7** A session ends on sign-out, after a period without use, and when the password changes or the account is disabled. A user
  can sign out of all devices.

### Ownership of data

- **OWN-1** Resume, facts, documents, screenshots, titles, locations, match scores, questions, answers, applications, own keys,
  usage and own settings each belong to one user. The database refuses a record without an owner, or one linked to another
  user's data.
- **OWN-2** Jobs, company boards, place names, plans and shared keys are common to everyone.
- **OWN-3** Each application records the version of the resume, the answers and the location preferences it was made from.
- **OWN-4** The separation also covers files, vector search, reused AI answers, live updates, the extension and workers.
- **OWN-5** Data from before accounts existed moves to one user's account without loss, after a backup.

### Access and rate limits

- **SEC-1** An endpoint without a stated access rule cannot be used. Admin endpoints refuse users and visitors, and the role is read
  from the database for each request.
- **SEC-2** Asking for another user's record gives "not found". Admins cannot read personal data through user endpoints.
- **SEC-3** Changing the email address, adding a key and deleting an account ask for the password again.
- **SEC-4** Unknown visitors, sign-in attempts, password links, signed-in users and AI requests each have a limit. The proposed
  numbers are in the [intent](changes/auth/intent.md). Sign-in limits also work without the cache.
- **SEC-5** Failed sign-ins and password requests look the same whether or not the account exists. Wrong attempts are slowed down
  without locking the real user out.
- **SEC-6** Addresses entered by users cannot reach the server's own network, unless the admin allows local addresses.
- **SEC-7** Sign-ins, refusals, admin actions and plan changes are kept in an activity record without personal content.

### Admin

- **ADM-1** Create an account by emailing a one-time link, by emailing a temporary password, or without email, in which case the
  link or password is shown once.
- **ADM-2** Disable, enable and delete accounts, reset access, end sessions, set the email check, and add another admin. The last
  working admin cannot be disabled or deleted.
- **ADM-3** Disabling an account stops its work and keeps its data. Deleting it removes its data everywhere, except payment
  records the law requires.
- **ADM-4** Manage plans, shared AI keys, the order of models by capability, email, and limits that affect everyone.
- **ADM-5** See account details, plans, usage, counts and failed work. Never resumes, answers, letters or locations.

### Email

- **MAIL-1** Send through standard or secure SMTP, always encrypted, except to a test server on the same computer. Details come from
  the admin page, or from `.env` if none are entered there.
- **MAIL-2** The admin can send a test email, and sees emails that failed after several attempts.
- **MAIL-3** Emails never contain resumes, answers or API keys. Links and temporary passwords are never stored readably.

### Plans and allowance

- **PLAN-1** Offer three monthly plans in Australian dollars. All have every feature and differ in AI allowance. The admin sets
  prices and allowances, and can give a plan without payment.
- **PLAN-2** Each new account gets a small AI allowance once, as a free trial.
- **PLAN-3** Payment takes place on Stripe's own page, by card or Google Pay. Only a verified message from Stripe activates a plan,
  and the same message counts once.
- **PLAN-4** A user's own key is used first. If it is missing, used up or failing, the shared keys are used, but only with an active
  plan or trial and remaining allowance.
- **PLAN-5** Allowance is counted by the real cost of requests and cannot be exceeded by parallel work. Failed requests and reused
  answers cost nothing. Unused allowance does not carry over. A model that could cost more than what is left is passed over for the
  next one the user allows, which can be a smaller model of the same provider.
- **PLAN-6** When a paid month ends without payment, the shared keys stop. The user can still sign in, see and download everything,
  answer by hand and submit prepared applications. Waiting AI work continues after payment.
- **PLAN-7** An upgrade applies at once. A downgrade or cancellation applies at the end of the paid month.

### Profile and resume

- **PRO-1** Upload a resume as PDF, DOCX, TXT or MD. The AI turns it into structured data.
- **PRO-2** The user can correct every field. The saved version is the **master resume**, the only source
  of truth for tailoring and answers.
- **PRO-3** Profile facts (name, email, phone, location, links, current role) are stored separately.
- **PRO-4** Changing the master resume re-ranks jobs. It does not alter submitted applications.

### Finding jobs

- **JOB-1** Read all open jobs from each enabled company board on Greenhouse, Lever and Ashby.
- **JOB-2** Start with a built-in list of boards. The user can add a board for everyone by pasting its URL, and can turn
  boards on or off for themselves.
- **JOB-3** Sync on a schedule and on demand. One failing board does not stop the others, and its error is
  shown.
- **JOB-4** Filter by job title, words to exclude, location, remote only, and age of posting.
- **JOB-5** Give each job a match score, and show which skills match and which are missing.
- **JOB-6** A job is stored once however often it is synced. Jobs removed from a board are marked closed and
  are not applied to.

- **JOB-7** After a resume is uploaded, suggest job titles that suit it. The user can accept, remove or add
  titles. Only confirmed titles are used, and a new resume brings new suggestions without removing them.
- **JOB-8** The user chooses locations in the dashboard, by picking from places found in current jobs or typing a
  city, state or country. Several can be chosen and put in order of preference, and jobs in preferred places
  are listed first. It starts with Melbourne, then the rest of Australia.
- **JOB-9** Changing titles or locations updates the job list straight away. It does not affect applications
  already queued.

- **JOB-10** The user can choose any country in the world, and several at once. No country is built into the
  rules, and Melbourne is only the starting choice. Answers about work permission stay separate for each country
  (ANS-4). How many jobs appear depends on which companies hire there, so the dashboard shows the number found and
  suggests adding boards when there are few.

### Queueing

- **QUE-1** Queue one job, a selection, or the best N above a minimum score.
- **QUE-2** A user can have only one application for a job, ever.
- **QUE-3** Respect the per-company cap, counted per user. Tell the user how many jobs were skipped because of it.
- **QUE-4** Users pause and resume their own work from the dashboard.
- **QUE-5** One user's long queue does not stop another user's applications from being prepared.

### Tailoring the resume

- **RES-1** The backend creates a new resume for every application by selecting, reordering and rewording
  content from the master resume to suit the job. The master resume itself is never changed.
- **RES-2** Check the result against the master resume. Any unsupported claim is replaced by the original
  wording, and the user can see that this happened.
- **RES-3** Show skills the job wants and the resume lacks. The user can add one to the master resume if it is
  true.
- **RES-4** The backend turns each new resume into a PDF with selectable text, viewable and downloadable in the
  dashboard.
- **RES-5** Tailoring can be turned off. Each application then gets a PDF of the master resume.
- **RES-6** Keep the exact PDF that was sent with its application.

### Writing the cover letter

- **COV-1** The backend writes a new cover letter for every application, using the master resume and the job
  description. It fits on one page.
- **COV-2** Check its claims about the user against the master resume. If any are unsupported, the AI tries once
  more, and after that the user is asked to correct the letter.
- **COV-3** The backend turns it into a PDF with selectable text, in the same style as the resume, viewable and
  downloadable in the dashboard.
- **COV-4** Attach the PDF where the form accepts a cover letter file, whether required or optional. Where the
  form has a cover letter text box instead, use the same text. If the form accepts neither, keep the letter with
  the application and do not send it.
- **COV-5** The user can edit the letter or choose not to send it during review. Editing creates a new PDF.
- **COV-7** Keep the exact PDF that was sent with its application.

### Answering questions

- **ANS-1** Choose each answer in the order defined in section 4, and record where it came from.
- **ANS-2** Unknown required questions go to the user. Unknown optional questions are left blank.
- **ANS-3** A question is asked once, even if many applications need it. It shows its options, a suggested
  answer if there is one, and how many applications are waiting.
- **ANS-4** Each saved answer has a scope:

  | Scope | Used for | Example |
  | --- | --- | --- |
  | Everywhere | Most questions, including privacy and consent questions with the same wording | Years of experience with a tool |
  | One place | Work permission, sponsorship, relocation, office attendance | Need for a visa in Germany |
  | One company | Open questions that name the company | "Why do you want to work here?" |

- **ANS-5** An answer is used only if it matches an option the form offers. Otherwise the user is asked.
- **ANS-6** The user can edit or delete saved answers. Applications already submitted do not change.

### AI help with answers

- **HELP-1** "Help me answer" is available in Questions and when editing an answer in Review. The user chooses the model there,
  without changing the main setting.
- **HELP-2** The user can say what to change, or use buttons such as shorter, longer and more formal. Earlier versions stay
  available, and two models can be compared.
- **HELP-3** Show the part of the resume an answer relies on. If there is none, ask the user for the missing fact.
- **HELP-4** Nothing is saved, and typed text is never overwritten, without the user's choice.
- **HELP-5** Suggestions for all open questions can be requested together. Questions section 4 keeps from the AI stay excluded.

### Review and approval

- **REV-1** Each application has its own dashboard link.
- **REV-2** Show the job, resume PDF, cover letter PDF, every question with its answer and origin, and a screenshot of the
  filled form.
- **REV-3** Highlight drafts, similarity matches, and required fields that need attention.
- **REV-4** The user can approve, edit an answer, or skip, using the mouse or keyboard.
- **REV-6** Editing an answer returns the application to preparation, then to review.

### Submitting

- **SUB-1** Submit exactly the approved answers and PDFs. If the form has changed so that they no longer fit,
  return the application to review.
- **SUB-2** Read every field back before submitting. Do not submit if any value is wrong.
- **SUB-3** Record success only when the site confirms it.
- **SUB-4** Hand over to the user on a CAPTCHA, emailed code, validation error or unsupported field.
- **SUB-5** If the result is unclear, mark it "Check result". The user sets the outcome.

### Browser extension

- **EXT-1** Show connection status, waiting reviews and open questions.
- **EXT-3** Fill a prepared application, including the resume and cover letter PDFs, on request. It never presses Submit.
- **EXT-4** Recognise the confirmation page and mark the application submitted. The user can also do this by
  hand.
- **EXT-5** Work only on supported job sites, and talk only to the local backend.
- **EXT-6** Work only after the user connects it to their account, which the user can undo in the dashboard.

### Settings

- **SET-1** Switch the AI provider and model, or choose "Automatic (best available)", and test the connection. Own keys are entered
  under Advanced, closed by default.
- **SET-2** Keys can be replaced or removed but never viewed again. Changing the address of a custom provider removes its key.
- **SET-3** Users change their per-company cap, similarity threshold and resume tailoring. The admin changes the number of workers
  and the sync interval.
- **SET-4** Changes apply without a restart.
- **SET-5** Turn the reuse of AI answers on or off, clear what is stored, and see how many answers were reused and how
  many requests were sent.

### Choosing a working AI provider

- **PROV-1** Check all providers that have a key in parallel, on a schedule and after a failure, without paid requests. Show each
  as working, limited, not working or without a key.
- **PROV-2** Automatic choice takes the most capable model among providers that work, have a key and are allowed by the user.
- **PROV-3** After a timeout, rate limit, used-up credit, refused key or provider error, try the next best provider, within a maximum
  number of attempts and total time. If all fail, the work waits.
- **PROV-4** A provider chosen by hand is tried first. The user decides whether others may follow, and can switch any provider off.
- **PROV-5** The provider and model can be changed in Settings, in the header, and beside an AI-assisted answer.
- **PROV-6** Each AI result records its provider and model, and whether automatic switching took place.

### Checking AI input and output

- **GRD-1** Every AI request, with any provider or key, passes the same checks.
- **GRD-2** Before sending: keep instructions, the user's material and untrusted text apart, clean or flag text that tries to give the
  AI orders, send only what the task needs, and limit the size.
- **GRD-3** After receiving: check the format, the form's options and the truth rules. Refuse secrets, our instructions, unexpected
  links and program code. Try once more, then ask the user.
- **GRD-4** The AI only returns text, which is shown as plain text. It cannot take any action.
- **GRD-5** A request stopped by these checks is not tried with another provider.

### Queue for AI work

- **STEP-1** AI work is split into small steps and carried by the queue. AI help the user is waiting for goes ahead of bulk work.
  Help with one answer on screen is short, so it is asked directly.
- **STEP-2** A change and its queue message are saved in the same database transaction, and the message is sent afterwards
  (transactional outbox).
- **STEP-3** Each step has a status (section 6), number of attempts, times and last error. Failed steps can be started again.
- **STEP-4** A message delivered twice has its effect once: one result and one cost.
- **STEP-5** Postgres is the record. If the queue is down or emptied, the work stays in Postgres and is sent later.
- **STEP-6** Submitting to an employer does not depend on queue messages and keeps the rules of SUB-1 to SUB-5.

### Traceability and monitoring

- **OBS-1** Every request and piece of background work has a tracing number that follows it through all parts to its result. Error
  messages show it to the user.
- **OBS-2** Logs and measurements of all parts can be viewed and searched in one place, by tracing number, application or account ID.
- **OBS-3** Dashboards show the overview, AI, queue, security and business. Alerts report no working provider, stuck work, rising
  errors and failing payment messages.
- **OBS-4** Only admins can open monitoring. It has its own sign-in, and can be reached from this computer only.
- **OBS-5** If monitoring is down, the product keeps working.
- **OBS-6** Logs are kept for 30 days and measurements for 90 **(proposed)**. The activity record does not expire with them.

### Reusing AI answers

The aim is to use fewer AI tokens without ever giving a job an answer that was made for something else.

- **AIC-1 Exact reuse.** An AI request identical to an earlier one gets the stored answer, without calling the
  provider. Identical means the same user, provider, address, model, instructions, material, input and expected format.
- **AIC-2 Reuse by meaning (semantic caching).** A question worded differently but meaning the same can also get the
  stored answer. This applies only to requests marked as safe for it, such as resume-based answers to application
  questions. Everything except the wording must be identical, including the resume, and both questions must contain the
  same meaningful words, including numbers, negations, places and skills. Similarity alone is not enough: "minimum
  experience" and "maximum experience" are 94% similar.
- **AIC-3 Never by meaning.** Resumes, cover letters, resume reading and drafts naming a company are never reused by
  meaning, because two similar jobs still need different texts.
- **AIC-4** Changing the resume, provider, model or instructions means the old answers no longer apply. Stored answers
  expire after 30 days.
- **AIC-5** A reused answer passes the same checks as a new one, and keeps the same origin during review.
- **AIC-6** Asking for something again with a button, such as new title suggestions, always calls the provider.
- **AIC-7** Failed or invalid AI answers are never stored.
- **AIC-8** The cache is only a copy. If it is unavailable or emptied, everything still works and the provider is called.
- **AIC-9** Material repeated across requests, such as the resume, is sent first and in the same form, so that providers
  offering prompt caching charge less for it.

## 6. Application states

| State | Meaning | Next |
| --- | --- | --- |
| Queued | Waiting for a worker | Preparing |
| Preparing | Creating the resume and cover letter, and working out answers | Needs answers, Ready, Failed |
| Needs answers | Waiting for the user's answers | Queued |
| Ready | Waiting for review | Approved, Queued (after an edit), Skipped |
| Approved | Waiting to be submitted | Submitting |
| Submitting | A worker is sending it | Submitted, Needs you, Check result, Ready, Approved (if stopped before Submit was pressed) |
| Needs you | The user must finish it in Chrome | Submitted, Skipped |
| Check result | Submit was pressed but the outcome is unclear | Submitted, Needs you |
| Failed | An error stopped preparation | Queued (retry), Skipped |
| Submitted, Skipped | Finished | None |

### Steps of AI work

Each step inside Preparing, and other AI work such as reading a resume, has its own status:

| Status | Meaning | Next |
| --- | --- | --- |
| Pending | Saved, not yet in the queue | Published |
| Published | In the queue | Processing, Pending (if the queue lost it) |
| Processing | A worker is on it | Done, Retrying, Waiting, Failed |
| Retrying | A temporary error, tried again after a pause | Processing, Failed |
| Waiting | Needs a plan, a working provider or the user | Pending |
| Done | Result saved | None |
| Failed | Out of attempts | Pending (started again) |

**After a crash:** A step in Processing is tried again once its claim expires. Preparing returns to Queued. Submitting returns to Approved only if Submit had not been
pressed; otherwise it becomes Check result.

## 7. Dashboard screens

| Screen | Contents |
| --- | --- |
| Jobs | Job title and location choices, ranked list with search and filters, job details, queue actions |
| Review | Applications to approve, with keyboard shortcuts |
| Applications | Every application, its state and its history |
| Questions | Open questions first, then saved answers |
| Profile | Resume upload, master resume, profile facts |
| Sources | Company boards, last sync, errors |
| Settings | AI provider, limits, plan and payment, password, connected extension, own keys under Advanced |
| Sign in | Sign in, ask for a password link, set a password |
| Admin | Users, email, plans, AI providers, usage, activity, system. A separate area |

All screens update live. If the connection drops, the dashboard says so, reconnects and reloads.

## 8. Data

| Record | Holds |
| --- | --- |
| Source | Platform, company, enabled, last sync, last error |
| Job | Details, description, link, score, matched and missing skills, open or closed |
| Application | Job, state, tailored resume, cover letter, both PDFs, form fields, answers with origins, screenshot, timestamps |
| Application event | What happened and when |
| Question | Text, options, scope, suggested answer, saved answer |
| Application question | Which applications wait for which questions |
| Profile | Facts and master resume |
| Settings | Each user's preferences, limits and encrypted own keys. System limits and encrypted shared keys |
| Account | Name, email, username, role, password hash, email check, state |
| Session, one-time link | Account, hash, expiry |
| Plan, subscription | Price, allowance, paid period, state |
| AI use | User, step, provider, model, cost, whether an own key was used |
| Step, outbox record | Kind of work, status, attempts, times, tracing number, last error |
| Activity | Who did what and when |

The vector database holds embeddings for questions, resume passages and jobs. All of it can be rebuilt
from Postgres, except reusable AI answers, which are simply asked for again. PDFs and screenshots are files on disk,
outside version control.

The cache holds AI answers, which can contain resume content, so it follows the same privacy rule as the databases. API
keys are never stored in it.

## 9. Interfaces

**HTTP** covers profile, sources, jobs, applications, questions and settings, plus actions such as sync,
queue, approve, skip, retry and mark submitted. Accounts, plans and admin actions have their own endpoints. The dashboard and extension use the same API. Exact
endpoints belong in the technical plan.

**WebSocket** messages go only to the user they concern. They tell clients that a question opened, an application changed state, or a list needs
reloading. They carry no secrets or resume content.

**External services**

| Service | Data sent |
| --- | --- |
| Job boards | Nothing personal when listing jobs. The approved answers and PDFs when submitting |
| AI provider | Resume content, job descriptions and application questions |
| Stripe | The user's email address and chosen plan. Card details go from the user to Stripe directly |
| Email server | The recipient's name and address, and the message |

## 10. Quality requirements

- **NFR-1 Volume:** handle a queue of 1,000 applications and tens of thousands of stored jobs.
- **NFR-2 Parallelism:** 1 to 12 workers, 4 by default **(proposed)**, and never two on the same application.
- **NFR-3 Recovery:** no lost work or duplicate submission after a crash or restart.
- **NFR-4 Politeness:** limit simultaneous requests to each platform, and back off when told to.
- **NFR-5 Privacy:** follow the "Local and private" rule in section 3. Refuse requests from other websites.
- **NFR-6 Untrusted text:** job postings and forms are data. Instructions inside them are ignored.
- **NFR-7 Accessibility:** the dashboard works by keyboard, and never shows state by colour alone.
- **NFR-8 Setup:** starts with `npm start`, which also starts the databases. If no Chrome is installed, a browser is
  downloaded. It can also run entirely in Docker (section 11).
- **NFR-10 Spikes:** 1,000 AI steps queued at once by several users are finished without loss, and the dashboard stays responsive.
- **NFR-9 AI use:** no AI request is paid for twice when a stored answer applies (AIC-1 to AIC-9).

There is no target for applications per hour yet. It depends on the AI provider's limits, new questions and
CAPTCHAs, so it should be set after measuring.

## 11. Running in Docker, and automatic checks

### Containers

- **DEP-1** The whole product can run in Docker with one command: application, Postgres, vector database, cache, queue
  and monitoring. The
  application image holds the backend and the built dashboard.
- **DEP-2** The image contains no secrets, resumes or other personal data. Those stay in a data folder outside it, shared
  with the non-Docker way of running, so switching between the two loses nothing.
- **DEP-3** The application runs as an ordinary user inside its container, reports whether it is healthy, and stops cleanly.

### Automatic checks (CI)

- **CI-1** Every push to GitHub, on any branch, runs the type check, the dashboard build, all tests against real
  databases, and a build of the Docker image that must start and report healthy.
- **CI-2** A branch may be merged into `main` only when these checks pass. GitHub enforces this through a rule on `main`.
- **CI-3** The checks use no API keys or personal data, and never contact a real employer's form.
- **CI-4** Nothing is merged or deployed automatically. The user decides when to merge.
- **CI-5** Every push is also searched for secrets such as API keys, in the files and in the whole history. This is one of
  the checks CI-2 requires. A secret that is found counts as leaked, so it is replaced and not only deleted.

## 12. Acceptance scenarios

Run against a local test form. Each change also has its own "Done when" list.

1. **One answer, many applications.** Three applications need the same answer. Answering once releases all
   three.
2. **Similar but different.** A saved answer about working in the US is not used for a question about the UK.
3. **Invented skill.** The AI adds a skill missing from the master resume. It does not reach the PDF.
4. **Unclear result.** The form gives no confirmation. The application becomes "Check result" and is not sent
   again.
5. **Crash while submitting.** The backend stops after Submit is pressed. After a restart, nothing is sent
   twice.
6. **Changed form.** A required question appears after approval. The application is not submitted.
7. **CAPTCHA.** The worker stops, and the extension fills the form for the user to finish.
8. **Provider switch.** Changing the provider applies to the next AI request without a restart.
9. **Files for every application.** Two jobs are prepared. Each has its own resume PDF and cover letter PDF, with
    selectable text and content suited to that job, and the master resume is unchanged.
10. **Cover letter placement.** Of three forms, one takes a cover letter file, one has a text box and one has
    neither. The letter is attached, pasted in and not sent, in that order.
11. **Same AI request twice.** The second one is answered without calling the provider.
12. **Similar wording, different meaning.** "Have you used Java for 3 years?" does not reuse the answer to "Have you used
    Java for 5 years?", and neither does the same question after the resume changes.
13. **Cache stopped.** With Redis stopped, AI features still work.
14. **Two users.** Neither can reach the other's data, even with the right ID. Both can apply to the same job.
15. **Admin endpoints.** Each one is called by a visitor and by a normal user, and every call is refused.
16. **First admin.** The first start creates the admin from `.env`. A later start with another password there changes nothing.
17. **Provider down.** The first provider stops, and the next allowed one answers. One that is switched off receives nothing.
18. **Unpaid month.** The shared keys stop, waiting work is kept, and it continues after payment.
19. **Queue stopped.** Work saved while Kafka is down is finished after it returns, once.
20. **Following a piece of work.** One tracing number finds every log line of an application's preparation, and none contains
    personal data.

## 13. Open questions for the user

| # | Question | Suggested answer |
| --- | --- | --- |
| 1 | How many applications per company? | Up to 3, best matches first, adjustable (the user left the number to us) |
| 2 | How long should screenshots and PDFs be kept? | Until you delete them |
| 3 | Is a visual style planned? The `brand` skill file is only a placeholder | Neutral style until it is filled in |
| 4 | Are the proposed numbers in the success criteria right? | Yes, then adjust after the first real applications |
