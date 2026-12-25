# Product specification: automated job applications

**Status: draft, awaiting the user's review.**

Why the product exists, what it does, and the rules it must always follow. It is shared by every change. Each change,
such as the MVP, delivers part of it and has its own folder in `changes/`. Technologies are in
[TECH_STACK.md](TECH_STACK.md), and code rules in [STANDARDS.md](STANDARDS.md).

Requirements have IDs so that changes, plans and tests can refer to them. Items marked **(proposed)** are
suggestions the user has not confirmed.

**Changes so far**

| Change | Covers | Details |
| --- | --- | --- |
| MVP, the basic version | Everything here except the later features below | [intent](changes/mvp/intent.md), [plan](changes/mvp/plan.md) |

**Later features**, each to be added as its own change:

- More job sources used in Australia (planned next, after the MVP)
- Auto-submit: SUB-6, and the auto-submit parts of other requirements
- Bulk approval: REV-5
- Answering questions from the extension: part of EXT-1
- Adding jobs and boards from the extension: EXT-2
- Accounts, with registering and logging in: ACC-1 to ACC-11, and the "Accountable" rule in section 3
- Deployment to a server: DEP-4. Needs accounts first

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

**The product must let one person apply to many suitable jobs quickly, with a resume and cover letter made for
each job, while every claim stays true and the person stays in control of what is sent.**

## Success criteria

The product succeeds if all of these hold. Numbers marked **(proposed)** need the user's confirmation.

**Always, with no exceptions**

- **SC-1** No application is sent without the user's approval, except under the auto-submit rule in section 3.
- **SC-2** No job is applied to twice.
- **SC-3** No resume or cover letter contains a claim the master resume does not support.
- **SC-4** Every prepared application has its own resume PDF and cover letter PDF, created by the backend.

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

People who apply for jobs. Each registers an account and logs in, and everything they add or do belongs to that account
(ACC). Until the accounts change is built, there is one user on their own computer and no login.

| Part | Purpose |
| --- | --- |
| Backend | Finds jobs, prepares and submits applications, stores everything |
| Dashboard | Where the user sets up, reviews, answers and tracks |
| Browser extension | Fills forms in the user's own Chrome, adds jobs from supported pages, shows questions |
| Postgres | Main record of jobs, applications, questions, answers and settings |
| Vector database | Finds similar questions, relevant resume passages, matching jobs and reusable AI answers |
| Cache | Keeps recent AI answers so the same work is not paid for twice |

## 2. Main journeys

**First-time setup.** Choose an AI provider, add its key and pick a model. Upload a resume and correct
what was read from it. Set job preferences. Jobs then sync and are ranked.

**Applying in bulk.** Choose "queue the best N". Workers prepare applications in parallel. Answer any new
questions. Review the prepared applications one after another and approve. Watch the results arrive.

**Answering a question.** A question appears live in the dashboard and extension. The user answers once,
and every application waiting only for that answer continues without further action.

**Finishing by hand.** An application needs the user, for example because of a CAPTCHA. The user opens it
in Chrome, the extension fills it in, and the user checks it, solves the CAPTCHA and presses Submit.

## 3. Rules that must hold

- **Truthful resumes and cover letters.** Tailoring may reorder, select and reword. It may not add employers, titles,
  dates, numbers or skills that are not in the master resume. Cover letters follow the same limits when
  describing the user. Code enforces this, not only the prompt.
  Skills a job wants but the resume lacks are shown to the user, who can add them if they are true.
- **No surprise submissions.** Nothing is submitted without approval unless auto-submit is on and every
  answer is a profile fact or an exact saved answer. Drafts and similarity matches never qualify.
- **Files stay local until approval.** Preparing a form does not upload the resume or cover letter.
- **Never submit twice.** If the outcome of a submission is unclear, it is marked "Check result" and is
  not retried automatically.
- **No CAPTCHA bypassing** and no disguising the browser. Those go to the user.
- **Accountable.** Every resume, answer, key, application and submission belongs to exactly one account, and no account can
  see, use or change another's. The history shows which account did what.
- **Local and private.** Services can be reached from this computer only (127.0.0.1), also when they run in Docker. API keys are encrypted at rest and never sent
  back to the dashboard. Resume text is sent only to the AI provider the user picks.

## 4. How an answer is chosen

In order; the first one that applies wins:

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

### Accounts

- **ACC-1** A person registers with an email address and a password, then logs in with them.
- **ACC-2** Without logging in, only the register and login pages work. This covers every page, request, file and live
  update, and is enforced by the backend, not only hidden in the dashboard.
- **ACC-3** These belong to one account: profile and resume, documents, applications, questions and saved answers, job
  preferences and scores, AI provider and keys, and settings. The public job list and company boards are shared.
- **ACC-4** Rules about "once" apply to each account: one application per job, the per-company cap, and asking a question
  once. A saved answer or stored AI answer is never used for another account, neither exactly nor by meaning.
- **ACC-5** Workers act for the account that queued the application, with its resume, answers and AI key. One account's
  long queue does not hold up the others.
- **ACC-6** Passwords are stored only as slow, salted hashes, never as text, and never appear in logs. A new password has at
  least 12 characters and is not a commonly used one **(proposed)**.
- **ACC-7** A login ends when the user logs out, and after 30 days without use **(proposed)**. Changing the password
  logs out every other device.
- **ACC-8** Repeated wrong passwords are slowed down. Logging in and registering do not reveal whether an email address
  already has an account.
- **ACC-9** The extension is connected to one account by its user, who can disconnect it. It only gets that account's
  applications.
- **ACC-10** Each account has an activity record: logins, failed logins, password and key changes, and each application
  queued, approved, submitted or skipped, with the time. It holds no passwords, keys or resume text, and cannot be edited
  in the dashboard.
- **ACC-11** Data from before accounts existed goes to the first account registered on that computer. The user can later
  delete an account, together with everything that belongs to it.

### Profile and resume

- **PRO-1** Upload a resume as PDF, DOCX, TXT or MD. The AI turns it into structured data.
- **PRO-2** The user can correct every field. The saved version is the **master resume**, the only source
  of truth for tailoring and answers.
- **PRO-3** Profile facts (name, email, phone, location, links, current role) are stored separately.
- **PRO-4** Changing the master resume re-ranks jobs. It does not alter submitted applications.

### Finding jobs

- **JOB-1** Read all open jobs from each enabled company board on Greenhouse, Lever and Ashby.
- **JOB-2** Start with a built-in list of boards. The user can add a board by pasting its URL, and can turn
  boards on or off.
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
- **QUE-2** A job can have only one application, ever.
- **QUE-3** Respect the per-company cap. Tell the user how many jobs were skipped because of it.
- **QUE-4** Pause and resume all work from the dashboard.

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
- **COV-6** A cover letter counts as an AI draft, so an application that would send one always waits for review.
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

### Review and approval

- **REV-1** Each application has its own dashboard link.
- **REV-2** Show the job, resume PDF, cover letter PDF, every question with its answer and origin, and a screenshot of the
  filled form.
- **REV-3** Highlight drafts, similarity matches, and required fields that need attention.
- **REV-4** The user can approve, edit an answer, or skip, using the mouse or keyboard.
- **REV-5** Bulk approval is available for selected applications. Drafts are pointed out before confirming.
- **REV-6** Editing an answer returns the application to preparation, then to review.

### Submitting

- **SUB-1** Submit exactly the approved answers and PDFs. If the form has changed so that they no longer fit,
  return the application to review.
- **SUB-2** Read every field back before submitting. Do not submit if any value is wrong.
- **SUB-3** Record success only when the site confirms it.
- **SUB-4** Hand over to the user on a CAPTCHA, emailed code, validation error or unsupported field.
- **SUB-5** If the result is unclear, mark it "Check result". The user sets the outcome.
- **SUB-6** Auto-submit is off by default and follows the conditions in section 3. Optional questions left
  blank do not prevent it.

### Browser extension

- **EXT-1** Show connection status, waiting reviews and open questions. Questions can be answered there.
- **EXT-2** On a supported job page, add the job or its company's board.
- **EXT-3** Fill a prepared application, including the resume and cover letter PDFs, on request. It never presses Submit.
- **EXT-4** Recognise the confirmation page and mark the application submitted. The user can also do this by
  hand.
- **EXT-5** Work only on supported job sites, and talk only to the local backend.

### Settings

- **SET-1** Switch the AI provider and model, enter keys, and test the connection.
- **SET-2** Keys can be replaced or removed but never viewed again.
- **SET-3** Change the number of workers, per-company cap, similarity threshold, sync interval, resume
  tailoring and auto-submit.
- **SET-4** Changes apply without a restart.
- **SET-5** Turn the reuse of AI answers on or off, clear what is stored, and see how many answers were reused and how
  many requests were sent.

### Reusing AI answers

The aim is to use fewer AI tokens without ever giving a job an answer that was made for something else.

- **AIC-1 Exact reuse.** An AI request identical to an earlier one gets the stored answer, without calling the
  provider. Identical means the same provider, address, model, instructions, material, input and expected format.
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
| Submitting | A worker is sending it | Submitted, Needs you, Check result, Ready |
| Needs you | The user must finish it in Chrome | Submitted, Skipped |
| Check result | Submit was pressed but the outcome is unclear | Submitted, Needs you |
| Failed | An error stopped preparation | Queued (retry), Skipped |
| Submitted, Skipped | Finished | None |

With auto-submit on, a fully certain application goes from Preparing straight to Approved.

**After a crash:** Preparing returns to Queued. Submitting returns to Approved only if Submit had not been
pressed; otherwise it becomes Check result.

## 7. Dashboard screens

| Screen | Contents |
| --- | --- |
| Register and log in | The only pages available without logging in |
| Overview | Count in each state, what needs the user now, recent activity |
| Jobs | Job title and location choices, ranked list with search and filters, job details, queue actions |
| Review | Applications to approve, with keyboard shortcuts |
| Applications | Every application, its state and its history |
| Questions | Open questions first, then saved answers |
| Profile | Resume upload, master resume, profile facts |
| Sources | Company boards, last sync, errors |
| Settings | AI provider, workers, limits, auto-submit |
| Account | Password, connected extension, activity record, log out, delete account |

All screens update live. If the connection drops, the dashboard says so, reconnects and reloads.

## 8. Data

| Record | Holds |
| --- | --- |
| Account | Email address, password hash, when it was created |
| Login | Account, device, start, last use |
| Activity | Account, what happened and when |
| Source | Platform, company, enabled, last sync, last error |
| Job | Details, description, link, score, matched and missing skills, open or closed |
| Application | Job, state, tailored resume, cover letter, both PDFs, form fields, answers with origins, screenshot, timestamps |
| Application event | What happened and when |
| Question | Text, options, scope, suggested answer, saved answer |
| Application question | Which applications wait for which questions |
| Profile | Facts and master resume |
| Settings | Preferences, limits and encrypted keys |

Every record except Source and Job names the account it belongs to. A job's score and skills are kept for each account.

The vector database holds embeddings for questions, resume passages and jobs. All of it can be rebuilt
from Postgres, except reusable AI answers, which are simply asked for again. PDFs and screenshots are files on disk,
outside version control.

The cache holds AI answers, which can contain resume content, so it follows the same privacy rule as the databases. API
keys are never stored in it.

## 9. Interfaces

**HTTP** covers profile, sources, jobs, applications, questions and settings, plus actions such as sync,
queue, approve, skip, retry and mark submitted. The dashboard and extension use the same API. Exact
endpoints belong in the technical plan.

**WebSocket** messages tell clients that a question opened, an application changed state, or a list needs
reloading. They carry no secrets or resume content.

**External services**

| Service | Data sent |
| --- | --- |
| Job boards | Nothing personal when listing jobs. The approved answers and PDFs when submitting |
| AI provider | Resume content, job descriptions and application questions |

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
- **NFR-9 AI use:** no AI request is paid for twice when a stored answer applies (AIC-1 to AIC-9).

There is no target for applications per hour yet. It depends on the AI provider's limits, new questions and
CAPTCHAs, so it should be set after measuring.

## 11. Running in Docker, and automatic checks

### Containers

- **DEP-1** The whole product can run in Docker with one command: application, Postgres, vector database and cache. The
  application image holds the backend and the built dashboard.
- **DEP-2** The image contains no secrets, resumes or other personal data. Those stay in a data folder outside it, shared
  with the non-Docker way of running, so switching between the two loses nothing.
- **DEP-3** The application runs as an ordinary user inside its container, reports whether it is healthy, and stops cleanly.
- **DEP-4** The same image can later be deployed to a server. It **must not** be reachable from the
  internet until accounts (ACC) are built and HTTPS is used. The change that deploys it settles where it runs.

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
7. **Auto-submit with a draft.** Auto-submit is on, but one answer is a draft. The application waits for
   review.
8. **CAPTCHA.** The worker stops, and the extension fills the form for the user to finish.
9. **Provider switch.** Changing the provider applies to the next AI request without a restart.
10. **Files for every application.** Two jobs are prepared. Each has its own resume PDF and cover letter PDF, with
    selectable text and content suited to that job, and the master resume is unchanged.
11. **Cover letter placement.** Of three forms, one takes a cover letter file, one has a text box and one has
    neither. The letter is attached, pasted in and not sent, in that order.
12. **Same AI request twice.** The second one is answered without calling the provider.
13. **Similar wording, different meaning.** "Have you used Java for 3 years?" does not reuse the answer to "Have you used
    Java for 5 years?", and neither does the same question after the resume changes.
14. **Cache stopped.** With Redis stopped, AI features still work.
15. **Two accounts.** Two people use the same installation. Neither can open the other's resume, applications, questions,
    PDFs or live updates, even with the exact address, and both can apply to the same job.
16. **Not logged in.** Every address except registering and logging in is refused, including PDFs and the live connection.

## 13. Open questions for the user

| # | Question | Suggested answer |
| --- | --- | --- |
| 1 | For the later auto-submit feature: may it send a tailored resume you have not seen? | No: use the master resume, or wait for review |
| 2 | How many applications per company? | Up to 3, best matches first, adjustable (the user left the number to us) |
| 3 | Should there be a daily submission limit? | Yes, adjustable, starting low until results look right |
| 4 | How long should screenshots and PDFs be kept? | Until you delete them |
| 5 | Is a visual style planned? The `brand` skill file is only a placeholder | Neutral style until it is filled in |
| 6 | Are the proposed numbers in the success criteria right? | Yes, then adjust after the first real applications |
| 7 | Who may register: only you, people you invite, or anyone? | Only you and people you invite. Open registration also needs email checks and protection from misuse |
| 8 | How does someone get back in after forgetting the password? | A recovery code shown once when registering, because the product sends no email |
| 9 | When should accounts be built? | Directly after the MVP, and before any deployment to a server |
