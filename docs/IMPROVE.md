# Improve the harness

Run this at Deploy, after the review fixes and before the merge.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught.
   Fixes in the commit messages and "What the build changed" in the change's `plan.md` show the rest.
2. For a mistake that has happened twice, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead. A check counts only once it was seen to run,
   and to fail when the mistake is put back. Tell the person which two cases led to each correction.
3. Remove anything out of date, starting with the stage and the description of the project in AGENTS.md and docs/STATUS.md.
4. Improve this file, so that the next round makes a better change. Keep this as the last step.
