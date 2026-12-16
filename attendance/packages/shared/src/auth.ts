import { z } from 'zod';

/** GET /auth/me: the signed-in employee (from XX_DIGI_EMP_MASTER). */
export const meSchema = z.object({
  userId: z.number(),
  userName: z.string().nullable(),
  employeeNumber: z.string(),
  fullName: z.string(),
  email: z.string().nullable(),
  jobTitle: z.string().nullable(),
  department: z.string().nullable(),
  /** Effective ATTENDANCE permission keys from Security Administration (e.g. ATTENDANCE.HUB:VIEW). */
  permissions: z.array(z.string()),
});

export type Me = z.infer<typeof meSchema>;
