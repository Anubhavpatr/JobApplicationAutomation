/** An error whose message is written for the user and safe to show in the dashboard. */
export class UserFacingError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** A service we depend on is in trouble. The same request can work later, so work in the queue waits for it. */
export class UnavailableError extends UserFacingError {
  constructor(message: string) { super(message, 502); }
}
