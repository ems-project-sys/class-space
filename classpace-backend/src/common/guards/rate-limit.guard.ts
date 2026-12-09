import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  keyPrefix?: string;
}

export const RATE_LIMIT_KEY = 'rateLimit';
export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);

interface Bucket {
  count: number;
  resetAt: number;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly jwt?: JwtService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) {
      return true;
    }

    const http = context.switchToHttp();
    const request = http.getRequest<
      Request & { user?: { sub?: string } }
    >();
    const response = http.getResponse<Response>();

    const forwarded = request.headers['x-forwarded-for'];
    const ip =
      (Array.isArray(forwarded)
        ? forwarded[0]
        : forwarded?.split(',')[0]?.trim()) ||
      request.ip ||
      'unknown';

    let userId = request.user?.sub;
    if (!userId && this.jwt && request.headers.authorization?.startsWith('Bearer ')) {
      try {
        const verified = this.jwt.verify<{ sub?: string }>(
          request.headers.authorization.slice(7),
        );
        userId = verified?.sub;
      } catch {
        // Nieprawidłowy token rozliczamy po adresie IP
      }
    }

    const identity = userId ? `user:${userId}` : `ip:${ip}`;
    const bucketKey = `${options.keyPrefix || request.path}:${identity}`;
    const now = Date.now();

    if (this.buckets.size > 5000) {
      for (const [key, entry] of this.buckets.entries()) {
        if (entry.resetAt <= now) {
          this.buckets.delete(key);
        }
      }
    }

    const current = this.buckets.get(bucketKey);
    if (!current || current.resetAt <= now) {
      this.buckets.set(bucketKey, {
        count: 1,
        resetAt: now + options.windowMs,
      });
      response.setHeader('X-RateLimit-Limit', String(options.limit));
      response.setHeader(
        'X-RateLimit-Remaining',
        String(Math.max(0, options.limit - 1)),
      );
      return true;
    }

    current.count += 1;
    const remaining = Math.max(0, options.limit - current.count);
    response.setHeader('X-RateLimit-Limit', String(options.limit));
    response.setHeader('X-RateLimit-Remaining', String(remaining));

    if (current.count > options.limit) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((current.resetAt - now) / 1000),
      );
      response.setHeader('Retry-After', String(retryAfterSec));
      throw new HttpException(
        `Zbyt wiele żądań. Spróbuj ponownie za ${retryAfterSec} s.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  resetAll() {
    this.buckets.clear();
  }
}