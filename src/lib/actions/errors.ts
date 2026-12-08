export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

/** Turn Postgres/PostgREST errors into messages a person can act on. */
export function friendlyDbError(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "42501":
      return "You don't have permission to do that.";
    case "P0002":
      return "That invite code isn't valid, or the trip is closed.";
    case "P0001":
      return error.message;
    case "23505":
      return "That conflicts with an existing entry. Refresh and try again.";
    case "23514":
      return "Some values aren't valid — check dates and lengths.";
    case "28000":
      return "Your session has expired. Please log in again.";
    default:
      return "Something went wrong. Please try again.";
  }
}
