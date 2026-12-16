// Zamil single sign-on and Security Administration permissions for the attendance system, through
// the shared hub code (packages/hub-kit): the backend forwards the HttpOnly Zamil cookie to the
// main server, which returns the employee number and the caller's ATTENDANCE permissions (cached
// 30 s). Every user needs ATTENDANCE.HUB:VIEW to use the attendance system at all.
import type { Request, Response } from 'express';
import { createZamilClient, type ZamilClient, type ZamilContext } from '@zamil/hub-kit/zamil';
import type { ZamilAuthConfig } from '../config';
import { AppError } from '../lib/errors';

export type { ZamilContext };
export type ZamilResolver = (req: Request) => Promise<ZamilContext>;
export type ZamilRevoker = (req: Request, res: Response) => Promise<void>;

export function attendanceZamil(config: ZamilAuthConfig): ZamilClient {
  return createZamilClient({
    module: 'ATTENDANCE',
    hubName: 'the attendance system',
    config,
    enforceHubAccess: config.enforceHubAccess,
    toError: (code, message, details) => new AppError(code, message, details),
  });
}
