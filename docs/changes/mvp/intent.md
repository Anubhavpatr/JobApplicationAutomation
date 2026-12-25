# MVP intent: automated job applications

The MVP is the basic version and the first part of the product. Later features are separate changes. The
whole product, including the rules that always apply and how answers are chosen, is described in
[the product specification](../../spec.md).

## Goal

Find relevant jobs in the locations the user chooses, create a truthful resume and cover letter for each one,
fill in the application form, and let the user approve each application before it is sent. The user's time goes
only on review and on questions nobody has answered before.

The system must be able to handle a queue of 1,000 jobs. The first real batches will be smaller, because the
MVP's three platforms have few Australian jobs.

## Decisions made by the user

| Topic | Decision |
| --- | --- |
| Submitting | The user approves each application. The auto-submit switch the user asked for comes later, as its own change. |
| Job sources | Company career sites on Greenhouse, Lever and Ashby. No bots on LinkedIn or Indeed. |
| Job titles | Suggested from the uploaded resume, then confirmed by the user. |
| Locations | Chosen by the user in the dashboard. Starts with Melbourne, then the rest of Australia. Any country can be chosen. |
| AI provider | Switchable from the dashboard: Claude, Gemini, Groq, or any OpenAI-compatible endpoint. |
| Stack | TypeScript on Node, React dashboard, TypeScript browser extension. |
| Storage | Postgres and a vector database, each in its own Docker container. |
| AI cost | Reuse earlier AI answers: exact matches from Redis, and matching questions by meaning. |
| Docker and CI | The whole application also runs in Docker, ready to deploy later. Every push is tested on GitHub before it can be merged into `main`. |

## How it works

1. **Discover.** Public job-board APIs are synced on a schedule. Jobs are filtered by the user's
   preferences and scored against the resume (cosine similarity plus skill overlap).
2. **Queue.** The user queues single jobs or "the best N". A per-company cap avoids flooding one employer.
3. **Prepare.** Parallel workers create the resume and cover letter as PDFs, read the form, and work out each answer.
4. **Ask.** Anything unknown becomes a question, pushed to the dashboard by WebSocket.
   One answer releases every application waiting for it.
5. **Review.** The dashboard shows every answer with its origin, both PDFs, and a screenshot of
   the filled form. The user approves, edits, or skips. Each application has its own link.
6. **Submit.** A worker refills the form with exactly the approved answers and submits it. If a CAPTCHA
   or anything unexpected appears, it stops and the user finishes in their own Chrome, where the
   extension fills the form and the user presses Submit.

## Known limits

- All three platforms load a CAPTCHA script. Some submissions will need the user's own browser, and
  how many cannot be known before real use.
- Volume depends on the AI provider's rate limits and on how many unique questions come up. Early
  applications ask the most; later ones reuse the answers.
- Forms with unusual widgets or extra required files go to the user to finish.
- Employers can see several applications from one person, hence the per-company cap.

## Out of scope for the MVP

**Planned as later changes:** more job sources used in Australia (next), auto-submit, bulk approval, and answering questions or adding jobs from the
extension.

**Not planned:** LinkedIn and Indeed automation, Workday, email inbox tracking.

**Later:** accounts with registering and logging in (ACC in the specification), then deployment to a server, which needs accounts
and HTTPS first.

## Done when

- `npm start` brings up the whole system, and so does `npm run docker`, entirely in Docker.
- Repeating an AI request does not call the provider again.
- A push to GitHub runs all checks.
- Real jobs sync from all three platforms.
- Job titles are suggested from the resume, and locations can be changed in the dashboard.
- A test application goes through question, answer, review, approval and submission against a local
  test form, with several workers in parallel, and is never submitted twice.
- Each application gets its own resume PDF and cover letter PDF, created by the backend.
- Provider and model can be changed from the dashboard.
- The extension connects to the backend and fills a form.
