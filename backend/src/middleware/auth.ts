import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { db } from '../db/knex';
import { HttpError } from '../lib/errors';

export type Role = 'admin' | 'manager' | 'employee';
export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function signToken(user: { id: number; role: Role }): string {
  return jwt.sign({ role: user.role }, config.jwtSecret, {
    subject: String(user.id),
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'UNAUTHENTICATED', 'Missing bearer token');

  let sub: string;
  try {
    sub = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }).sub as string;
  } catch {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Invalid or expired token');
  }

  // Load the user each time so deleted users and role changes take effect at once.
  const row = await db('users').where({ id: Number(sub) }).first('id', 'name', 'email', 'role');
  if (!row) throw new HttpError(401, 'UNAUTHENTICATED', 'User no longer exists');
  req.user = row as AuthUser;
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to do this');
    }
    next();
  };

export const isManager = (u: AuthUser) => u.role === 'admin' || u.role === 'manager';
