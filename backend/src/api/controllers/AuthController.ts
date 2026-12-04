import { NextFunction, Request, Response } from 'express';
import { ValidationError } from '../../domain/errors/AppError';
import { AccountChanges, AuthService } from '../../services/auth/AuthService';
import { currentUserId } from '../middleware/authenticate';

// Reads email and password from a request body and rejects anything that is not text.
function credentialsFrom(body: unknown): { email: string; password: string } {
  const { email, password } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw new ValidationError('Email and password are required');
  }
  return { email, password };
}

// Only these five fields are read; anything else in the body (such as an id) is ignored.
function accountChangesFrom(body: unknown): AccountChanges {
  const { email, newPassword, currentPassword, name, avatarUrl } = (body ?? {}) as Record<string, unknown>;
  if (typeof currentPassword !== 'string' || currentPassword === '') {
    throw new ValidationError('Current password is required');
  }
  if (email !== undefined && typeof email !== 'string') {
    throw new ValidationError('Email must be text');
  }
  if (newPassword !== undefined && typeof newPassword !== 'string') {
    throw new ValidationError('New password must be text');
  }
  if (name !== undefined && typeof name !== 'string') {
    throw new ValidationError('Name must be text');
  }
  if (avatarUrl !== undefined && avatarUrl !== null && typeof avatarUrl !== 'string') {
    throw new ValidationError('The picture link must be text');
  }
  return { currentPassword, email, newPassword, name, avatarUrl };
}

export class AuthController {
  constructor(private readonly service: AuthService) {}

  register = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = credentialsFrom(req.body);
      const name = (req.body as Record<string, unknown>).name;
      if (name !== undefined && typeof name !== 'string') {
        throw new ValidationError('Name must be text');
      }
      res.status(201).json(await this.service.register(email, password, name));
    } catch (err) {
      next(err);
    }
  };

  me = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await this.service.getAccount(currentUserId(req)));
    } catch (err) {
      next(err);
    }
  };

  updateMe = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = currentUserId(req);
      res.json(await this.service.updateAccount(userId, accountChangesFrom(req.body)));
    } catch (err) {
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = credentialsFrom(req.body);
      res.json(await this.service.login(email, password));
    } catch (err) {
      next(err);
    }
  };
}