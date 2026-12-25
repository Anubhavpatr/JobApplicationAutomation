# Status

**Stage: build.** The MVP is being built step by step from [changes/mvp/plan.md](changes/mvp/plan.md).

| Step | State |
| --- | --- |
| 1. Foundation | Done |
| 2. Settings and AI | Done. Workers, company limit, similarity and tailoring can be saved, and take effect in step 6 |
| 3. Profile | Done |
| 4. Jobs | Done |
| 4b. AI cache, Docker and CI | Done, except that the checks have not run on GitHub yet and the rule on `main` is not switched on |
| 5. Form engine | Done |
| 6. Preparing | Next. The next review stop is after it |
| 7 to 10 | Not started |

## Try it

1. Start Docker Desktop, then run `npm install` (first time only) and `npm start`.
   To run everything in Docker instead, use `npm run docker`, and `docker compose stop app` to stop. Only one of the two can
   run at a time.
2. Open http://localhost:4100. Press Ctrl+C in the terminal to stop.
3. In Settings, choose an AI provider, save a key, test the connection and pick a model.
4. In Profile, upload a resume, correct it and save.
5. In Jobs, choose titles and places. The first start reads every company in Sources, which takes a few minutes.

Checks: `npm test` (needs the database containers running, and Chrome) and `npm run typecheck`. `npx vitest run --project unit`
runs only the quick ones; the others are `integration` and `browser`.

## Not verified yet

- The form engine has read 35 real forms, but has only filled in the local copies. How real sites react to an attached file is
  based on their markup.
- Reuse by meaning is built and tested, and is first used when questions are answered in step 6.
- The Docker image has no browser yet. It is added in step 6, when workers need one.
- No real AI provider has been called, so AI title suggestions are unproven with a real model. Tests use a stand-in that imitates the providers.

## Temporary

- `draft/` holds early code to be rewritten in step 6 and then deleted. Do not import from it.
