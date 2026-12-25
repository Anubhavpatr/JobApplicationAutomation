# Local test forms

Copies of the three form styles, for tests. They follow the real pages' markup and behaviour, checked on 2026-12-25 against
35 public forms. Nothing here contacts an employer.

Address: `/<greenhouse|lever|ashby>/<any job name>`, with these options:

- `after`: what Submit leads to. `confirm` (default), `captcha`, `code`, `error`, `silent`, `slow` (the button reads
  "Submitting…" for a second first) or `advert` (leaves for a page that only has the advert)
- `extra=1`: adds a required question, as if the employer had changed the form
- `followups=1`: adds two questions that are each followed by "If yes, please explain" (Lever only)
- `letter=file|text|none`: how the form accepts a cover letter (Greenhouse only)
