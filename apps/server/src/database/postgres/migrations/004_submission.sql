alter table applications
  add column send_letter boolean not null default true,
  add column letter_changed boolean not null default false, -- its PDF has to be made again
  add column keep_answers boolean not null default false, -- prepared again after an edit: everything reviewed stays as it is
  add column review_note text, -- why it came back to review
  add column submit_pressed_at timestamptz, -- written before Submit is pressed, and never cleared
  -- The last safeguard against sending twice: once Submit was pressed, it cannot be approved again.
  add constraint never_submit_twice check (submit_pressed_at is null or state not in ('approved', 'ready', 'queued', 'preparing'));
