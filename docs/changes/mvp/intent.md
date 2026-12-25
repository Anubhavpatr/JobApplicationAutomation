# MVP intent: automated job applications

The MVP is the first part of the product. The whole product, including the rules that always apply and how
answers are chosen, is described in [the product specification](../../spec.md).

## Goal

Find relevant jobs, tailor a truthful resume to each one, fill in the application form, and let the
user approve and send applications in bulk. The target is a queue of 1,000 jobs, with the user's time
spent only on review and on questions nobody has answered before.

## Decisions made by the user

| Topic | Decision |
| --- | --- |
| Submitting | The user approves each application by default. A dashboard switch can turn on auto-submit for applications where every answer is certain. |
| Job sources | Company career sites on Greenhouse, Lever and Ashby. No bots on LinkedIn or Indeed. |
| AI provider | Switchable from the dashboard: Claude, Gemini, Groq, or any OpenAI-compatible endpoint. |
| Stack | TypeScript on Node, React dashboard, TypeScript browser extension. |
| Storage | Postgres and a vector database, each in its own Docker container. |

## How it works

1. **Discover.** Public job-board APIs are synced on a schedule. Jobs are filtered by the user's
   preferences and scored against the resume (cosine similarity plus skill overlap).
2. **Queue.** The user queues single jobs or "the best N". A per-company cap avoids flooding one employer.
3. **Prepare.** Parallel workers tailor the resume, read the form, and work out each answer.
4. **Ask.** Anything unknown becomes a question, pushed to the dashboard and extension by WebSocket.
   One answer releases every application waiting for it.
5. **Review.** The dashboard shows every answer with its origin, the tailored PDF, and a screenshot of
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

LinkedIn and Indeed automation, Workday, email inbox tracking, multiple users, cloud hosting.

## Done when

- `docker compose up -d` and `npm start` bring up the whole system.
- Real jobs sync from all three platforms.
- A test application goes through question, answer, review, approval and submission against a local
  test form, with several workers in parallel, and is never submitted twice.
- Provider, model and auto-submit can be changed from the dashboard.
- The extension connects to the backend and fills a form.
