import { z } from 'zod';

type Issue = { path: string; message: string };

/**
 * Throw this from any route to send a clean error response:
 *   throw new HttpError(404, 'not_found', 'No such facility');
 * The error handler turns it into { error: code, message, issues? }.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: Issue[];
  /** Extra fields merged into the response body, e.g. { current } on a version conflict. */
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    issues?: Issue[],
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
    this.details = details;
  }
}

const Uuid = z.uuid();

/**
 * A real UUID (8-4-4-4-12 hex, version and variant bits). Anything looser reaches a uuid column
 * and makes Postgres throw, which would turn a bad header or URL into a 500.
 */
export function isUuid(value: unknown): value is string {
  return Uuid.safeParse(value).success;
}

/** Validates input against a shared Zod schema, or throws a 400 listing every invalid field. */
export function parseInput<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(
      400,
      'validation_error',
      'Some fields are invalid',
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

/** Parses a numeric :id route parameter. */
export function idParam(value: unknown): number {
  const id = Number(value);
  // 2^31 − 1 is the largest id Postgres' integer columns can hold.
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647)
    throw new HttpError(400, 'bad_id', 'Invalid id');
  return id;
}
