import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { and, asc, eq } from 'drizzle-orm';
import type { Request } from 'express';
import {
  DemoLoginRequestSchema,
  LoginRequestSchema,
  type LoginResponse,
  type StaffUser,
} from '@barangay/shared';
import type { AppContext } from '../context';
import { staffSessions, users } from '../db/schema';
import { DUMMY_PASSWORD_HASH, newToken, sha256, verifyPassword } from '../auth/crypto';
import { loadBarangayIds, requireStaff } from '../auth/middleware';
import { writeAudit } from '../audit';
import { HttpError, parseInput } from '../http';

type UserRow = typeof users.$inferSelect;

export function authRouter(ctx: AppContext): Router {
  const router = Router();

  /** A new staff session: the token goes to the phone once, only its hash is stored. */
  async function startSession(user: UserRow, req: Request): Promise<LoginResponse> {
    const token = newToken();
    const expiresAt = new Date(Date.now() + ctx.env.SESSION_TTL_DAYS * 86_400_000);
    await ctx.db.insert(staffSessions).values({
      tokenHash: sha256(token),
      userId: user.id,
      expiresAt,
      userAgent: req.get('user-agent')?.slice(0, 200) ?? null,
    });
    await writeAudit(ctx.db, {
      orgId: user.orgId,
      actorUserId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      ip: req.ip,
    });
    return {
      token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        orgId: user.orgId,
        name: user.name,
        email: user.email,
        role: user.role,
        barangayIds: await loadBarangayIds(ctx.db, user.id),
        isActive: user.isActive,
      },
    };
  }

  // Slows down password guessing. Only wrong tries count: when an emergency starts, a whole team
  // may sign in at once from the municipal hall's one address.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: ctx.env.NODE_ENV === 'test' ? 1000 : 20,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'too_many_attempts', message: 'Too many sign-in attempts. Try again later.' },
  });

  router.post('/auth/login', loginLimiter, async (req, res) => {
    const { email, password } = parseInput(LoginRequestSchema, req.body);
    const [user] = await ctx.db.select().from(users).where(eq(users.email, email)).limit(1);

    // Always run a password check so a missing account takes as long as a wrong password.
    const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !passwordOk || !user.isActive) {
      await writeAudit(ctx.db, {
        orgId: user?.orgId ?? null,
        actorUserId: null,
        action: 'auth.login_failed',
        entityType: 'user',
        entityId: user?.id ?? null,
        after: { email },
        ip: req.ip,
      });
      throw new HttpError(401, 'invalid_credentials', 'Incorrect email or password');
    }

    res.json(await startSession(user, req));
  });

  // The demo button has its own, roomier limit: a class trying the demo on one Wi-Fi network
  // shares an IP address, and those clicks must not use up anyone's password attempts.
  const demoLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: ctx.env.NODE_ENV === 'test' ? 1000 : 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'too_many_attempts', message: 'Too many sign-in attempts. Try again later.' },
  });

  // Public demo only (DESIGN §10): "Try as admin / responder" without a password. The demo's
  // accounts belong to a fictional municipality whose data is rebuilt every day.
  router.post('/auth/demo', demoLimiter, async (req, res) => {
    if (!ctx.env.DEMO_MODE) throw new HttpError(404, 'not_found', 'Not found');
    const { role } = parseInput(DemoLoginRequestSchema, req.body);
    const [user] = await ctx.db
      .select()
      .from(users)
      .where(and(eq(users.orgId, ctx.defaultOrgId), eq(users.role, role), eq(users.isActive, true)))
      .orderBy(asc(users.createdAt))
      .limit(1);
    if (!user) throw new HttpError(404, 'not_found', 'The demo has no account for this role');
    res.json(await startSession(user, req));
  });

  router.post('/auth/logout', requireStaff(), async (req, res) => {
    const staff = req.staff!;
    await ctx.db.delete(staffSessions).where(eq(staffSessions.tokenHash, staff.sessionHash));
    await writeAudit(ctx.db, {
      orgId: staff.orgId,
      actorUserId: staff.id,
      action: 'auth.logout',
      entityType: 'user',
      entityId: staff.id,
      ip: req.ip,
    });
    res.status(204).end();
  });

  router.get('/auth/me', requireStaff(), (req, res) => {
    const staff = req.staff!;
    const body: StaffUser = {
      id: staff.id,
      orgId: staff.orgId,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      barangayIds: staff.barangayIds,
      isActive: true,
    };
    res.json(body);
  });

  return router;
}
