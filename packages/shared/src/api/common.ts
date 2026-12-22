import { z } from 'zod';

/** Every API error has this shape. `issues` is present for validation errors. */
export const ApiErrorSchema = z.object({
  error: z.string(),
  message: z.string(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ApiErrorBody = z.infer<typeof ApiErrorSchema>;

/**
 * Philippine mobile number, normalised to E.164: +639XXXXXXXXX, or +638XXXXXXXXX (some networks give
 * out 0895–0898 and 0817). Landlines have fewer digits after +63, so they never match.
 */
export const PH_MOBILE_REGEX = /^\+63[89]\d{9}$/;

/**
 * Accepts the ways people actually type PH mobile numbers — 09171234567, 9171234567,
 * 639171234567, +63 917 123 4567, 0063 917…, +63 (0)917… — and returns +639171234567, or null if it
 * isn't one.
 */
export function normalizePhMobile(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, '').replace(/^00/, '+');
  let rest: string;
  if (digits.startsWith('+63')) rest = digits.slice(3);
  else if (digits.startsWith('63')) rest = digits.slice(2);
  else if (digits.startsWith('0')) rest = digits.slice(1);
  else rest = digits;
  const e164 = `+63${rest.replace(/^0/, '')}`;
  return PH_MOBILE_REGEX.test(e164) ? e164 : null;
}

export const PhoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizePhMobile(value);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a Philippine mobile number, e.g. 0917 123 4567',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const IdParamSchema = z.coerce.number().int().positive();
export const UuidSchema = z.uuid();
