import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: string;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}

describe('AuthService', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    session: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    passwordResetToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    systemLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const jwt = {
    sign: jest.fn().mockReturnValue('access-token'),
  };

  const mail = {
    isConfigured: jest.fn().mockReturnValue(false),
    sendMail: jest.fn().mockResolvedValue({ delivered: false }),
  };

  const config = {
    get: jest.fn((key: string) => {
      if (key === 'FRONTEND_URL') return 'http://localhost:5173';
      if (key === 'NODE_ENV') return 'test';
      return undefined;
    }),
  };

  let service: AuthService;
  let createdUserData: Partial<UserRecord>;

  beforeEach(() => {
    jest.clearAllMocks();
    createdUserData = {};
    prisma.session.create.mockResolvedValue({ id: 'session-1' });
    prisma.systemLog.create.mockResolvedValue({ id: 'log-1' });
    service = new AuthService(
      prisma as never,
      jwt as never,
      mail as never,
      config as never,
    );
  });

  it('registers a user with hashed password and creates a session', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(({ data }: { data: UserRecord }) => {
      createdUserData = data;
      return Promise.resolve({
        ...data,
        id: 'user-1',
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
    });

    const result = await service.register({
      name: 'Jan Kowalski',
      email: 'Test@WSB.pl',
      password: 'Password123',
    });

    expect(
      await bcrypt.compare('Password123', createdUserData.passwordHash || ''),
    ).toBe(true);
    expect(createdUserData.email).toBe('test@wsb.pl');
    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toBeDefined();
    expect(result.user).toEqual({
      id: 'user-1',
      name: 'Jan Kowalski',
      email: 'test@wsb.pl',
      role: 'wykladowca',
    });
  });

  it('rejects registration for an existing email', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });

    await expect(
      service.register({
        name: 'Jan Kowalski',
        email: 'test@wsb.pl',
        password: 'Password123',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs in with valid credentials and returns session tokens', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Jan Kowalski',
      email: 'test@wsb.pl',
      role: 'wykladowca',
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      passwordHash: await bcrypt.hash('Password123', 4),
    });

    const result = await service.login({
      email: 'test@wsb.pl',
      password: 'Password123',
    });

    expect(result.accessToken).toBe('access-token');
    expect(jwt.sign).toHaveBeenCalledWith({
      sub: 'user-1',
      email: 'test@wsb.pl',
      name: 'Jan Kowalski',
      role: 'wykladowca',
      sid: 'session-1',
    });
  });

  it('locks the account on the 5th consecutive failed password attempt', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Jan Kowalski',
      email: 'test@wsb.pl',
      role: 'wykladowca',
      isActive: true,
      failedLoginAttempts: 4,
      lockedUntil: null,
      passwordHash: await bcrypt.hash('Password123', 4),
    });

    await expect(
      service.login({
        email: 'test@wsb.pl',
        password: 'WrongPassword1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: expect.objectContaining({
          failedLoginAttempts: 0,
          lockedUntil: expect.any(Date),
        }),
      }),
    );
  });

  it('rejects login for a deactivated account', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Jan Kowalski',
      email: 'test@wsb.pl',
      role: 'wykladowca',
      isActive: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      passwordHash: await bcrypt.hash('Password123', 4),
    });

    await expect(
      service.login({
        email: 'test@wsb.pl',
        password: 'Password123',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});