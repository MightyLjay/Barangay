import type { ErrorRequestHandler, RequestHandler } from 'express';
import { describeError, isBadValue } from '../db/errors';
import { HttpError } from '../http';

/** Every error response has the same shape: { error: <code>, message: <text>, issues? }. */
export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({ error: 'not_found', message: `No route for ${req.method} ${req.path}` });
};

// Express recognises an error handler by its 4 parameters, so `_next` must stay.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) return _next(err);

  if (err instanceof HttpError) {
    res
      .status(err.status)
      .json({ ...err.details, error: err.code, message: err.message, issues: err.issues });
    return;
  }

  // Errors from express.json() carry a status, e.g. 400 (bad JSON) or 413 (body too large).
  const status: number = typeof err?.status === 'number' ? err.status : 500;
  if (status >= 500) {
    if (isBadValue(err)) {
      // Most likely the sender's mistake, but a query of ours could be wrong too.
      console.warn(describeError(err));
      res.status(400).json({ error: 'bad_value', message: 'A value in the request is not valid' });
      return;
    }
    console.error(describeError(err));
    res.status(500).json({ error: 'internal_error', message: 'Something went wrong' });
    return;
  }
  res.status(status).json({
    error: status === 413 ? 'payload_too_large' : 'bad_request',
    message: String(err?.message ?? 'Bad request'),
  });
};
