import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const jwt = {
    verify: jest.fn(),
  };
  const prisma = {
    session: {
      findUnique: jest.fn(),
    },
  };
  let guard: JwtAuthGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new JwtAuthGuard(jwt as never, prisma as never);
  });

  const createContext = (authorization?: string) => {
    const request: { headers: Record<string, string>; user?: unknown } = {
      headers: authorization ? { authorization } : {},
    };
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as ExecutionContext;

    return { context, request };
  };

  it('rejects a request without a bearer token', async () => {
    const { context } = createContext();

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('attaches the verified token payload and validates active session', async () => {
    const payload = {
      sub: 'user-1',
      email: 'test@wsb.pl',
      name: 'Jan Kowalski',
      role: 'wykladowca',
      sid: 'session-1',
    };
    jwt.verify.mockReturnValue(payload);
    prisma.session.findUnique.mockResolvedValue({
      id: 'session-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        isActive: true,
        role: 'wykladowca',
        name: 'Jan Kowalski',
        email: 'test@wsb.pl',
      },
    });

    const { context, request } = createContext('Bearer valid-token');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual(payload);
    expect(jwt.verify).toHaveBeenCalledWith('valid-token');
  });

  it('rejects a revoked session even if JWT signature is valid', async () => {
    jwt.verify.mockReturnValue({
      sub: 'user-1',
      role: 'wykladowca',
      sid: 'revoked-session',
    });
    prisma.session.findUnique.mockResolvedValue({
      id: 'revoked-session',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user: { isActive: true, role: 'wykladowca', name: 'Jan', email: 'a@b.pl' },
    });

    const { context } = createContext('Bearer valid-token');

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an invalid token', async () => {
    jwt.verify.mockImplementation(() => {
      throw new Error('invalid token');
    });
    const { context } = createContext('Bearer invalid-token');

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});