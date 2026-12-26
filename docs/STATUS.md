# Status

**Stage: build.** The MVP was built step by step from [changes/mvp/plan.md](changes/mvp/plan.md). Auth follows, on the branch `auth`, from
[changes/auth/plan.md](changes/auth/plan.md).

| Step | State |
| --- | --- |
| 1. Foundation | Done |
| 2. Settings and AI | Done |
| 3. Profile | Done |
| 4. Jobs | Done |
| 4b. AI cache, Docker and CI | Done. `main` accepts only changes that pass Secrets, Tests and Docker image |
| 5. Form engine | Done |
| 6. Preparing | Done |
| 7. Review and submission | Done |
| 8. Extension | Done, waiting for the user's review |
| 9. Volume | Done, see below. `npm run test:volume` prepares and sends 1,000 applications to the local test forms |
| 10. Finish | Done. Every page passes an automatic check (axe-core, WCAG 2.2 AA) in light and dark, and can be used with the keyboard alone |

| Part of Auth | State |
| --- | --- |
| P1. Accounts and ownership | Done |
| P2. Traceability | Done |
| P3. Queue of steps and Kafka | Done |
| P4. Admin pages, email and limits | Done |
| P5. Guardrails and providers | Done |
| P6. Help with answers | Done |
| P7. Plans and payment | Done against an imitated Stripe. A test payment with a real Stripe account is still needed |
| Finish | Done, waiting for the user's review and test |

## Try it

You need [Node.js 24](https://nodejs.org), [Docker Desktop](https://www.docker.com/products/docker-desktop/) and Google Chrome.

0. **First time only.** Copy `.env.example` to `.env` and fill in `ADMIN_USERNAME`, `ADMIN_PASSWORD` (at least 12 characters, not a
   common one) and `GRAFANA_PASSWORD`. If you used JobPilot before there were accounts, start Docker Desktop and run
   `npm run backup` first: without a copy, the update does not touch your data and does not start.
1. Start Docker Desktop, then run `npm install` (first time and after an update) and `npm start`.
   To run everything in Docker instead, use `npm run docker`, and `docker compose stop app` to stop. Only one of the two can
   run at a time.
2. Open http://localhost:4100/admin and sign in as the first admin. Add an account for yourself, or, if there was data already, open
   "Edit" at "Existing data", enter your name and email address, and choose "Reset access". You get a temporary password.
   Then sign in with it at http://localhost:4100. Press Ctrl+C in the terminal to stop.
3. As admin, open "AI providers" and save a key there, or put it in `.env`. It is shared by all users, within the free trial or a plan.
   In "Plans", set prices and allowances, or give yourself a plan. A key of your own goes under Settings, "Advanced".
   For a model on this computer, the admin first allows local addresses in "System".
4. In Profile, upload a resume, correct it and save.
5. In Jobs, choose titles and places. The first start reads every company in Sources, which takes a few minutes.
6. In Jobs, queue a few of the best. Answer what is asked in Questions, then open Review.
   **"Approve and send" sends a real application to the company.** Nothing is sent without it.
7. For the extension, run `npm run build` (part of `npm start`, but not of `npm run docker`). Open `chrome://extensions`, turn on
   Developer mode, choose "Load unpacked" and select `apps/extension/dist`. When an application says "Needs you", choose
   "Open the form" and then "Fill in the form" in JobPilot's panel. Connect it once: in Settings, get a code under "Browser extension",
   click the JobPilot icon in Chrome and enter it. You press Submit. After an update, press the reload arrow there.

**Payment** needs a [Stripe](https://dashboard.stripe.com) account in test mode. Put `STRIPE_SECRET_KEY` in `.env`, run
`stripe listen --forward-to localhost:4100/api/payment-messages`, put the secret it shows in `STRIPE_WEBHOOK_SECRET`, and restart.
Then offer a plan as admin, and pay as a user with the card 4242 4242 4242 4242.

**Monitoring** is at http://localhost:3300 (user `admin`, password from `GRAFANA_PASSWORD`). To follow a piece of work, search in
Explore for its number: `{app="jobpilot"} | json | trace="..."`.

**More AI workers**, only with `npm run docker`: `docker compose --profile app up -d --scale ai-worker=3`.

If the first admin's password is lost, run `npm run reset-admin`.

Checks: `npm test` (needs the database containers running, and Chrome) and `npm run typecheck`. `npx vitest run --project unit`
runs only the quick ones; the others are `integration` and `browser`.

## Volume and memory

Measured on 2026-12-26 on the development computer (16 GB), with an imitated AI and 30,000 other jobs:

| Run | Result |
| --- | --- |
| 1,000 applications, after P1 | All prepared and sent exactly once, with a restart in the middle. 66 minutes. 95% of the requests for the job list took up to 2 seconds, over the limit of 1. The query was rewritten afterwards |
| 1,000 applications, after P7 | Stopped by Claude Code at 927 prepared, because the computer ran out of memory. None had failed. **Not repeated in full** |
| 100 applications, after P7 | All prepared and sent exactly once, with a restart in the middle. 95% of the requests for the job list took up to 1 second, all others up to 0.1 |

`npm run docker` with two AI workers uses about 2 GB: 350 MB for the application, 250 MB for each worker, 370 MB for Kafka, 600 MB for
monitoring, and the rest for the databases. With little memory, `docker compose stop grafana prometheus loki` frees part of it, and
everything else keeps working.

## Ideas for later


Not planned in detail and not in the specification yet. Each gets its own branch, `intent.md` and `plan.md` when it starts.

- **More Australian job sources:** the next change after the MVP, because the three current platforms have few jobs there.
- **Auto-submit:** a switch, off by default, that sends an application without review only if every answer is certain.
- **Bulk approval:** approve several selected applications at once, with AI drafts pointed out first.
- **Answers in the extension:** answer open questions there instead of in the dashboard.
- **Adding jobs from the extension:** add a job, or its company's board, from the page being viewed.
- **Deployment:** run the Docker image on a server. It needs HTTPS first.
- **Overview screen:** one page with counts, what needs the user now, and recent activity.
- **Automatic scaling:** Kubernetes with KEDA adds AI workers by itself when much work waits. Needs a server with enough memory.
- **Daily limit:** an adjustable maximum of applications sent per day.

## Not verified yet

- No real AI provider, mail server or Stripe account has been used with the Auth change. Tests imitate all of them.
- Which prices and allowances make sense. The three plans hold proposals and are switched off until the admin sets them. "Plans"
  shows what an application costs on average, once a few were prepared.
- Replacing an authenticator app that is already set up does not ask for the password again.
- The form engine has read 35 real forms, but has only filled in the local copies. How real sites react to an attached file is
  based on their markup.
- The extension has only been used on the local test forms. The addresses of real confirmation pages are taken from the
  boards' known patterns. If one is missed, choose "I have submitted it".
- Preparing and submitting have only been run against the local test forms with an imitated AI. The quality of real resumes, letters and answers
  is unknown until a real provider is used.
- The truth check is strict and works on words: numbers, names, skills and words for more responsibility. It cannot notice every
  exaggeration written in ordinary words, so read each document during review.
