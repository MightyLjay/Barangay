/** Reading database errors: Drizzle wraps the driver's error, which may itself be wrapped again. */

type DbError = Error & { query?: unknown; code?: unknown; cause?: unknown };

function* chain(error: unknown): Generator<DbError> {
  for (let e = error, depth = 0; e instanceof Error && depth < 5; e = e.cause, depth++) {
    yield e as DbError;
  }
}

/** Postgres' five-character error code, e.g. 23505 for a value that must be unique. */
function postgresCode(error: unknown): string | null {
  for (const { code } of chain(error)) {
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
  }
  return null;
}

/**
 * True when Postgres could not store or read a value it was given (class 22: a number too large, a
 * date that doesn't exist). Trying again can't help: the sender has to change it.
 */
export function isBadValue(error: unknown): boolean {
  return postgresCode(error)?.startsWith('22') ?? false;
}

/**
 * What may go in the server's log. A failed query's own message lists every value in it: names,
 * phone numbers, password hashes. So only the query itself and what went wrong are kept.
 */
export function describeError(error: unknown): string {
  const errors = [...chain(error)];
  const failed = errors.find((e) => typeof e.query === 'string');
  if (!failed) return error instanceof Error ? (error.stack ?? error.message) : String(error);
  const code = postgresCode(error);
  const reason = errors.at(-1)!;
  // The text of a class 22 error quotes the value.
  const why = reason === failed || isBadValue(error) ? '' : ` ${reason.message}`;
  // The stack starts with the message, and a pasted note can hold a line that looks like the rest.
  const stack = failed.stack ?? '';
  const trace = stack.includes(failed.message)
    ? stack.slice(stack.indexOf(failed.message) + failed.message.length)
    : '';
  const where = trace.split('\n').filter((line) => /^\s+at /.test(line));
  return [`Query failed${code ? ` [${code}]` : ''}${why}: ${String(failed.query)}`, ...where].join(
    '\n',
  );
}
