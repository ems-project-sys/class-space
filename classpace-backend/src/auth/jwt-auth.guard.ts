import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma.service';

export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: string;
  sid?: string;
}

export type AuthenticatedRequest = Request & { user: JwtPayload };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: JwtPayload }>();
    const authorization = request.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Wymagany token dostępu.');
    }

    let payload: JwtPayload;
    try {
      payload = this.jwt.verify<JwtPayload>(authorization.slice(7));
    } catch {
      throw new UnauthorizedException('Nieprawidłowy lub wygasły token dostępu.');
    }

    if (this.prisma && payload.sid) {
      const session = await this.prisma.session.findUnique({
        where: { id: payload.sid },
        include: {
          user: {
            select: { isActive: true, role: true, name: true, email: true },
          },
        },
      });

      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt <= new Date() ||
        !session.user.isActive
      ) {
        throw new UnauthorizedException('Sesja wygasła lub została unieważniona.');
      }

      payload = {
        ...payload,
        role: session.user.role,
        name: session.user.name,
        email: session.user.email,
      };
    }

    request.user = payload;
    return true;
  }
}