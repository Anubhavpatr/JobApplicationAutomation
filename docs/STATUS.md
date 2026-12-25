# Status

**Stage: build.** The MVP is being built step by step from [changes/mvp/plan.md](changes/mvp/plan.md).

| Step | State |
| --- | --- |
| 1. Foundation | Done |
| 2. Settings and AI | Done |
| 3. Profile | Done |
| 4. Jobs | Done |
| 4b. AI cache, Docker and CI | Done. `main` accepts only changes that pass Secrets, Tests and Docker image |
| 5. Form engine | Done |
| 6. Preparing | Done, waiting for the user's review |
| 7. Review and submission | Next. Applications stop at "Ready for review" until then |
| 8 to 10 | Not started |

## Try it

1. Start Docker Desktop, then run `npm install` (first time only) and `npm start`.
   To run everything in Docker instead, use `npm run docker`, and `docker compose stop app` to stop. Only one of the two can
   run at a time.
2. Open http://localhost:4100. Press Ctrl+C in the terminal to stop.
3. In Settings, choose an AI provider, save a key, test the connection and pick a model.
4. In Profile, upload a resume, correct it and save.
5. In Jobs, choose titles and places. The first start reads every company in Sources, which takes a few minutes.
6. In Jobs, queue a few of the best. Answer what is asked in Questions, then look at the result in Applications. Nothing is sent.

Checks: `npm test` (needs the database containers running, and Chrome) and `npm run typecheck`. `npx vitest run --project unit`
runs only the quick ones; the others are `integration` and `browser`.

## Not verified yet

- The form engine has read 35 real forms, but has only filled in the local copies. How real sites react to an attached file is
  based on their markup.
- Preparing has only been run against the local test forms with an imitated AI. The quality of real resumes, letters and answers
  is unknown until a real provider is used.
- The truth check is strict and works on words: numbers, names, skills and words for more responsibility. It cannot notice every
  exaggeration written in ordinary words, so read each document during review.
- No real AI provider has been called, so AI title suggestions are unproven with a real model. Tests use a stand-in that imitates the providers.
