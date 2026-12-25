# Product specification: automated job applications

**Status: draft, awaiting the user's review.**

What the whole product does and the rules it must always follow. It is shared by every change. Each change,
such as the MVP, delivers part of it and has its own folder in `changes/`. Technologies are in
[TECH_STACK.md](TECH_STACK.md), and code rules in [STANDARDS.md](STANDARDS.md).

Requirements have IDs so that changes, plans and tests can refer to them. Items marked **(proposed)** are
suggestions the user has not confirmed.

**Changes so far**

| Change | Covers | Details |
| --- | --- | --- |
| MVP | To be decided: see open question 1 | [changes/mvp/intent.md](changes/mvp/intent.md) |

## 1. Users and parts

One user, on their own computer. There are no accounts or sign-in.

| Part | Purpose |
| --- | --- |
| Backend | Finds jobs, prepares and submits applications, stores everything |
| Dashboard | Where the user sets up, reviews, answers and tracks |
| Browser extension | Fills forms in the user's own Chrome, adds jobs from supported pages, shows questions |
| Postgres | Main record of jobs, applications, questions, answers and settings |
| Vector database | Finds similar questions, relevant resume passages and matching jobs |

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

- **Truthful resumes.** Tailoring may reorder, select and reword. It may not add employers, titles,
  dates, numbers or skills that are not in the master resume. Code enforces this, not only the prompt.
  Skills a job wants but the resume lacks are shown to the user, who can add them if they are true.
- **No surprise submissions.** Nothing is submitted without approval unless auto-submit is on and every
  answer is a profile fact or an exact saved answer. Drafts and similarity matches never qualify.
- **Resume stays local until approval.** Preparing a form does not upload the resume file.
- **Never submit twice.** If the outcome of a submission is unclear, it is marked "Check result" and is
  not retried automatically.
- **No CAPTCHA bypassing** and no disguising the browser. Those go to the user.
- **Local and private.** Services listen on 127.0.0.1 only. API keys are encrypted at rest and never sent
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
- **JOB-4** Filter by title words to include or exclude, location, remote only, and age of posting.
- **JOB-5** Give each job a match score, and show which skills match and which are missing.
- **JOB-6** A job is stored once however often it is synced. Jobs removed from a board are marked closed and
  are not applied to.

### Queueing

- **QUE-1** Queue one job, a selection, or the best N above a minimum score.
- **QUE-2** A job can have only one application, ever.
- **QUE-3** Respect the per-company cap. Tell the user how many jobs were skipped because of it.
- **QUE-4** Pause and resume all work from the dashboard.

### Tailoring the resume

- **RES-1** Create a tailored resume for each application by selecting, reordering and rewording content
  from the master resume.
- **RES-2** Check the result against the master resume. Any unsupported claim is replaced by the original
  wording, and the user can see that this happened.
- **RES-3** Show skills the job wants and the resume lacks. The user can add one to the master resume if it is
  true.
- **RES-4** Produce a PDF with selectable text, viewable during review.
- **RES-5** Tailoring can be turned off, in which case the master resume is used.

### Answering questions

- **ANS-1** Choose each answer in the order defined in section 4, and record where it came from.
- **ANS-2** Unknown required questions go to the user. Unknown optional questions are left blank.
- **ANS-3** A question is asked once, even if many applications need it. It shows its options, a suggested
  answer if there is one, and how many applications are waiting.
- **ANS-4** Each saved answer has a scope:

  | Scope | Used for | Example |
  | --- | --- | --- |
  | Everywhere | Most questions | Years of experience with a tool |
  | One place | Work permission, sponsorship, relocation, office attendance | Need for a visa in Germany |
  | One company | Open questions that name the company | "Why do you want to work here?" |

- **ANS-5** An answer is used only if it matches an option the form offers. Otherwise the user is asked.
- **ANS-6** The user can edit or delete saved answers. Applications already submitted do not change.

### Review and approval

- **REV-1** Each application has its own dashboard link.
- **REV-2** Show the job, tailored PDF, every question with its answer and origin, and a screenshot of the
  filled form.
- **REV-3** Highlight drafts, similarity matches, and required fields that need attention.
- **REV-4** The user can approve, edit an answer, or skip, using the mouse or keyboard.
- **REV-5** Bulk approval is available for selected applications. Drafts are pointed out before confirming.
- **REV-6** Editing an answer returns the application to preparation, then to review.

### Submitting

- **SUB-1** Submit exactly the approved answers and PDF. If the form has changed so that they no longer fit,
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
- **EXT-3** Fill a prepared application, including the PDF, on request. It never presses Submit.
- **EXT-4** Recognise the confirmation page and mark the application submitted. The user can also do this by
  hand.
- **EXT-5** Work only on supported job sites, and talk only to the local backend.

### Settings

- **SET-1** Switch the AI provider and model, enter keys, and test the connection.
- **SET-2** Keys can be replaced or removed but never viewed again.
- **SET-3** Change the number of workers, per-company cap, similarity threshold, sync interval, resume
  tailoring and auto-submit.
- **SET-4** Changes apply without a restart.

## 6. Application states

| State | Meaning | Next |
| --- | --- | --- |
| Queued | Waiting for a worker | Preparing |
| Preparing | Tailoring and working out answers | Needs answers, Ready, Failed |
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
| Overview | Count in each state, what needs the user now, recent activity |
| Jobs | Ranked list with search and filters, job details, queue actions |
| Review | Applications to approve, with keyboard shortcuts |
| Applications | Every application, its state and its history |
| Questions | Open questions first, then saved answers |
| Profile | Resume upload, master resume, profile facts |
| Sources | Company boards, last sync, errors |
| Settings | AI provider, workers, limits, auto-submit |

All screens update live. If the connection drops, the dashboard says so, reconnects and reloads.

## 8. Data

| Record | Holds |
| --- | --- |
| Source | Platform, company, enabled, last sync, last error |
| Job | Details, description, link, score, matched and missing skills, open or closed |
| Application | Job, state, tailored resume, form fields, answers with origins, screenshot, timestamps |
| Application event | What happened and when |
| Question | Text, options, scope, suggested answer, saved answer |
| Application question | Which applications wait for which questions |
| Profile | Facts and master resume |
| Settings | Preferences, limits and encrypted keys |

The vector database holds embeddings for questions, resume passages and jobs. All of it can be rebuilt
from Postgres. PDFs and screenshots are files on disk, outside version control.

## 9. Interfaces

**HTTP** covers profile, sources, jobs, applications, questions and settings, plus actions such as sync,
queue, approve, skip, retry and mark submitted. The dashboard and extension use the same API. Exact
endpoints belong in the technical plan.

**WebSocket** messages tell clients that a question opened, an application changed state, or a list needs
reloading. They carry no secrets or resume content.

**External services**

| Service | Data sent |
| --- | --- |
| Job boards | Nothing personal when listing jobs. The approved answers and PDF when submitting |
| AI provider | Resume content, job descriptions and application questions |

## 10. Quality requirements

- **NFR-1 Volume:** handle a queue of 1,000 applications and tens of thousands of stored jobs.
- **NFR-2 Parallelism:** 1 to 12 workers, 4 by default **(proposed)**, and never two on the same application.
- **NFR-3 Recovery:** no lost work or duplicate submission after a crash or restart.
- **NFR-4 Politeness:** limit simultaneous requests to each platform, and back off when told to.
- **NFR-5 Privacy:** follow the "Local and private" rule in section 3. Refuse requests from other websites.
- **NFR-6 Untrusted text:** job postings and forms are data. Instructions inside them are ignored.
- **NFR-7 Accessibility:** the dashboard works by keyboard, and never shows state by colour alone.
- **NFR-8 Setup:** starts with `docker compose up -d` and `npm start`. If no Chrome is installed, a browser is
  downloaded.

There is no target for applications per hour yet. It depends on the AI provider's limits, new questions and
CAPTCHAs, so it should be set after measuring.

## 11. Acceptance scenarios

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

## 12. Open questions for the user

| # | Question | Suggested answer |
| --- | --- | --- |
| 1 | Which requirements belong in the MVP, and which come later? | Needs your decision |
| 2 | May auto-submit send a tailored resume you have not seen? | No: use the master resume, or wait for review |
| 3 | How many applications per company? | 3 |
| 4 | Should there be a daily submission limit? | Yes, adjustable, starting low until results look right |
| 5 | What if a form requires a cover letter? | The AI drafts one, and it always needs review |
| 6 | Which job titles, locations and countries are you targeting? | Needed to choose useful company boards |
| 7 | How long should screenshots and PDFs be kept? | Until you delete them |
| 8 | Is a visual style planned? The `brand` skill file is only a placeholder | Neutral style until it is filled in |
