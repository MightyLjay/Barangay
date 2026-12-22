import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { ORG_TYPES } from '@barangay/shared';
import type { Db } from './client';
import { organizations, users } from './schema';
import { hashPassword } from '../auth/crypto';
import { writeAudit } from '../audit';
import { DEMO_ORG_SLUG } from '../env';

export const NewOrganizationSchema = z.object({
  /** Short web-safe name, also DEFAULT_ORG_SLUG. Never changes. */
  slug: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, digits and dashes')
    .max(40)
    .refine((slug) => slug !== DEMO_ORG_SLUG, {
      message: `"${DEMO_ORG_SLUG}" is the public demo, which is wiped every night: use another name`,
    }),
  name: z.string().trim().min(1).max(120),
  type: z.enum(ORG_TYPES).default('lgu'),
  adminName: z.string().trim().min(1).max(120),
  adminEmail: z.string().trim().toLowerCase().pipe(z.email()),
});
export type NewOrganization = z.input<typeof NewOrganizationSchema>;

/**
 * Creates a real organization and its first admin: the one step a fresh production database
 * needs before the API will start. Everything else (barangays, centers, hotlines, more staff)
 * the admin adds in the app. The password is generated here and shown once; nobody types it
 * into a config file.
 */
export async function createOrganization(db: Db, input: NewOrganization) {
  const data = NewOrganizationSchema.parse(input);
  const [slugTaken] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, data.slug));
  if (slugTaken) throw new Error(`Organization "${data.slug}" already exists.`);
  const [emailTaken] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, data.adminEmail));
  if (emailTaken) throw new Error(`A staff account for ${data.adminEmail} already exists.`);

  const password = randomBytes(12).toString('base64url');
  const passwordHash = await hashPassword(password);
  const result = await db.transaction(async (tx) => {
    const [org] = await tx
      .insert(organizations)
      .values({ slug: data.slug, name: data.name, type: data.type })
      .returning();
    const [admin] = await tx
      .insert(users)
      .values({
        orgId: org!.id,
        name: data.adminName,
        email: data.adminEmail,
        role: 'admin',
        passwordHash,
      })
      .returning();
    await writeAudit(tx, {
      orgId: org!.id,
      actorUserId: null, // run from the command line, not by a signed-in person
      action: 'organization.setup',
      entityType: 'organization',
      entityId: org!.id,
      after: { slug: data.slug, name: data.name, type: data.type, admin: data.adminEmail },
    });
    return { orgId: org!.id, adminId: admin!.id };
  });
  return { ...result, slug: data.slug, adminEmail: data.adminEmail, adminPassword: password };
}
