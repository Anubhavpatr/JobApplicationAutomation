# Local test forms

Copies of the three form styles, for tests. They follow the real pages' markup and behaviour, checked on 2026-12-25 against
35 public forms. Nothing here contacts an employer.

Address: `/<greenhouse|lever|ashby>/<any job name>`, with these options:

- `after`: what Submit leads to. `confirm` (default), `captcha`, `code`, `error` or `silent`
- `extra=1`: adds a required question, as if the employer had changed the form
- `letter=file|text|none`: how the form accepts a cover letter (Greenhouse only)
