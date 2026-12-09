import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma.service';
import type {
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  SsoExchangeDto,
} from './dto/auth.dto';

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  async register(input: RegisterDto, meta: SessionMeta = {}) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new ConflictException('Konto z tym adresem e-mail już istnieje.');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await this.prisma.user.create({
      data: {
        name: input.name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'wykladowca',
        isActive: true,
      },
    });

    await this.logAction(user.id, 'AUTH_REGISTER', `Utworzono konto ${user.email}`);
    await this.mail.sendMail({
      to: user.email,
      subject: 'Witamy w systemie ClassSpace (WSB Merito Gdynia)',
      text: `Cześć ${user.name},\n\nTwoje konto w systemie rezerwacji sal ClassSpace zostało utworzone.`,
    });

    return this.createSession(user, meta);
  }

  async login(input: LoginDto, meta: SessionMeta = {}) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new UnauthorizedException('Nieprawidłowy adres e-mail lub hasło.');
    }

    if (!user.isActive) {
      throw new ForbiddenException(
        'Konto zostało dezaktywowane. Skontaktuj się z administratorem.',
      );
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutesLeft = Math.ceil(
        (user.lockedUntil.getTime() - Date.now()) / 60000,
      );
      throw new UnauthorizedException(
        `Konto tymczasowo zablokowane po zbyt wielu błędnych próbach. Spróbuj za ${minutesLeft} min.`,
      );
    }

    const passwordMatches = await bcrypt.compare(
      input.password,
      user.passwordHash,
    );

    if (!passwordMatches) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MS) : null,
        },
      });

      await this.logAction(
        user.id,
        'AUTH_LOGIN_FAILED',
        `Nieudane logowanie (próba ${nextAttempts}/${MAX_FAILED_ATTEMPTS}) IP: ${meta.ipAddress || 'n/a'}`,
      );

      throw new UnauthorizedException('Nieprawidłowy adres e-mail lub hasło.');
    }

    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    await this.logAction(
      user.id,
      'AUTH_LOGIN_SUCCESS',
      `Logowanie z IP: ${meta.ipAddress || 'n/a'}`,
    );

    return this.createSession(user, meta);
  }

  async refresh(refreshToken: string, meta: SessionMeta = {}) {
    const tokenHash = this.hashToken(refreshToken);
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      !session.user.isActive
    ) {
      throw new UnauthorizedException('Sesja wygasła. Zaloguj się ponownie.');
    }

    const revoked = await this.prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (revoked.count === 0) {
      throw new UnauthorizedException('Sesja wygasła. Zaloguj się ponownie.');
    }

    return this.createSession(session.user, meta);
  }

  async logout(userId: string, sessionId?: string) {
    if (sessionId) {
      await this.prisma.session.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await this.logAction(userId, 'AUTH_LOGOUT', 'Wylogowano sesję użytkownika');
    return { success: true };
  }

  async logoutAll(userId: string) {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.logAction(
      userId,
      'AUTH_LOGOUT_ALL',
      'Unieważniono wszystkie aktywne sesje użytkownika',
    );
    return { success: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        ssoProvider: true,
        createdAt: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Konto jest nieaktywne.');
    }

    return user;
  }

  async requestPasswordReset(input: ForgotPasswordDto) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    const genericMessage =
      'Jeśli konto istnieje w systemie, wysłaliśmy instrukcję resetowania hasła na podany adres e-mail.';

    if (!user || !user.isActive) {
      return { message: genericMessage };
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    const frontendUrl =
      this.config.get<string>('FRONTEND_URL')?.split(',')[0]?.trim() ||
      'http://localhost:5173';
    const resetLink = `${frontendUrl}/?resetToken=${rawToken}`;

    await this.mail.sendMail({
      to: user.email,
      subject: 'ClassSpace – Resetowanie hasła',
      text: `Otrzymaliśmy prośbę o reset hasła.\n\nLink do resetu (ważny 15 minut):\n${resetLink}\n\nKod resetu: ${rawToken}`,
    });

    await this.logAction(user.id, 'AUTH_PASSWORD_RESET_REQUESTED', 'Wygenerowano token resetu');

    const isDevNoSmtp =
      !this.mail.isConfigured() &&
      this.config.get<string>('NODE_ENV') !== 'production';

    return isDevNoSmtp
      ? { message: genericMessage, devResetToken: rawToken }
      : { message: genericMessage };
  }

  async resetPassword(input: ResetPasswordDto) {
    const tokenHash = this.hashToken(input.token.trim());
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
      throw new BadRequestException(
        'Token resetowania hasła jest nieprawidłowy lub wygasł.',
      );
    }

    const passwordHash = await bcrypt.hash(input.newPassword, 12);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await this.logAction(
      record.userId,
      'AUTH_PASSWORD_RESET_COMPLETED',
      'Hasło zmienione i wylogowano wszystkie sesje',
    );

    return {
      message: 'Hasło zostało zmienione. Możesz zalogować się nowym hasłem.',
    };
  }

  getSsoConfig() {
    const authorizeUrl = this.config.get<string>('SSO_AUTHORIZE_URL');
    const clientId = this.config.get<string>('SSO_CLIENT_ID');
    const redirectUri = this.config.get<string>('SSO_REDIRECT_URI');
    const providerName =
      this.config.get<string>('SSO_PROVIDER_NAME') || 'WSB Merito (Microsoft 365)';

    if (!authorizeUrl || !clientId || !redirectUri) {
      return {
        enabled: false,
        providerName,
      };
    }

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: 'openid profile email',
      response_mode: 'query',
    });

    return {
      enabled: true,
      providerName,
      authorizationUrl: `${authorizeUrl}?${params.toString()}`,
    };
  }

  async exchangeSsoCode(input: SsoExchangeDto, meta: SessionMeta = {}) {
    const tokenUrl = this.config.get<string>('SSO_TOKEN_URL');
    const userInfoUrl = this.config.get<string>('SSO_USERINFO_URL');
    const clientId = this.config.get<string>('SSO_CLIENT_ID');
    const clientSecret = this.config.get<string>('SSO_CLIENT_SECRET');
    const redirectUri =
      input.redirectUri || this.config.get<string>('SSO_REDIRECT_URI');
    const allowedDomain = this.config.get<string>('SSO_ALLOWED_DOMAIN');

    if (!tokenUrl || !userInfoUrl || !clientId || !clientSecret || !redirectUri) {
      throw new ServiceUnavailableException(
        'Integracja z uczelnianym systemem SSO nie została jeszcze skonfigurowana na serwerze.',
      );
    }

    const tokenRes = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: input.code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!tokenRes.ok) {
      throw new UnauthorizedException('Nie udało się zweryfikować kodu SSO.');
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new UnauthorizedException('Brak tokenu z serwera uczelnianego.');
    }

    const profileRes = await fetch(userInfoUrl, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      signal: AbortSignal.timeout(8000),
    });

    if (!profileRes.ok) {
      throw new UnauthorizedException('Nie udało się pobrać profilu z SSO.');
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      preferred_username?: string;
      name?: string;
    };

    const email = (profile.email || profile.preferred_username || '')
      .trim()
      .toLowerCase();
    const subject = profile.sub;

    if (!email || !subject) {
      throw new UnauthorizedException('Profil SSO nie zawiera adresu e-mail.');
    }

    if (allowedDomain && !email.endsWith(`@${allowedDomain.toLowerCase()}`)) {
      throw new ForbiddenException(
        `Logowanie SSO dozwolone wyłącznie dla domeny @${allowedDomain}.`,
      );
    }

    let user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      const randomPassHash = await bcrypt.hash(randomBytes(24).toString('hex'), 12);
      user = await this.prisma.user.create({
        data: {
          name: profile.name?.trim() || email.split('@')[0],
          email,
          passwordHash: randomPassHash,
          role: 'wykladowca',
          ssoProvider: 'oidc',
          ssoSubject: subject,
          isActive: true,
        },
      });
    } else if (!user.isActive) {
      throw new ForbiddenException('Konto zostało dezaktywowane.');
    } else if (!user.ssoSubject) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { ssoProvider: 'oidc', ssoSubject: subject },
      });
    }

    await this.logAction(user.id, 'AUTH_SSO_LOGIN', `Logowanie SSO (${email})`);
    return this.createSession(user, meta);
  }

  private async createSession(
    user: { id: string; name: string; email: string; role: string },
    meta: SessionMeta,
  ) {
    const rawRefreshToken = randomBytes(48).toString('hex');
    const refreshTokenHash = this.hashToken(rawRefreshToken);

    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        userAgent: meta.userAgent?.slice(0, 255) || null,
        ipAddress: meta.ipAddress?.slice(0, 64) || null,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    });

    const payload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      sid: session.id,
    };

    return {
      accessToken: this.jwt.sign(payload),
      refreshToken: rawRefreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private async logAction(userId: string, action: string, details: string) {
    try {
      await this.prisma.systemLog.create({
        data: { userId, action, details },
      });
    } catch {
      // Logowanie audytowe nie przerywa głównego przepływu
    }
  }
}