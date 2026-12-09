import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getWarsawDateString } from '../common/utils/date.util';
import { PrismaService } from '../prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(role = 'admin') {
    const today = getWarsawDateString();
    const isAdmin = role === 'admin';

    const [totalRooms, activeRooms, activeReservationsToday, openIssues] =
      await Promise.all([
        this.prisma.room.count(),
        this.prisma.room.count({ where: { isActive: true } }),
        this.prisma.reservation.count({
          where: { date: today, status: 'ACTIVE' },
        }),
        this.prisma.issue.count({
          where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
        }),
      ]);

    if (!isAdmin) {
      return {
        totalRooms,
        activeRooms,
        activeReservationsToday,
        openIssues,
        timestamp: new Date().toISOString(),
      };
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [totalUsers, aiQueriesLast24h, aiErrorsLast24h] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.aiQueryLog.count({
        where: { createdAt: { gte: since24h } },
      }),
      this.prisma.aiQueryLog.count({
        where: { status: 'ERROR', createdAt: { gte: since24h } },
      }),
    ]);

    return {
      totalRooms,
      activeRooms,
      totalUsers,
      activeReservationsToday,
      openIssues,
      aiQueriesLast24h,
      aiErrorsLast24h,
      timestamp: new Date().toISOString(),
    };
  }

  async listUsers() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        ssoProvider: true,
        failedLoginAttempts: true,
        lockedUntil: true,
        createdAt: true,
        _count: {
          select: { reservations: true, reportedIssues: true },
        },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async updateUser(
    userId: string,
    actorId: string,
    data: { role?: string; isActive?: boolean; unlock?: boolean },
  ) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      throw new NotFoundException('Nie znaleziono użytkownika.');
    }

    if (userId === actorId && data.isActive === false) {
      throw new BadRequestException('Nie możesz dezaktywować własnego konta.');
    }

    if (userId === actorId && data.role !== undefined && data.role !== 'admin') {
      throw new BadRequestException(
        'Nie możesz obniżyć własnej roli administratora.',
      );
    }

    if (
      data.role !== undefined &&
      !['wykladowca', 'portiernia', 'admin'].includes(data.role)
    ) {
      throw new BadRequestException(
        'Nieprawidłowa rola. Dozwolone: wykladowca, portiernia, admin.',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.role !== undefined ? { role: data.role } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.unlock
          ? { failedLoginAttempts: 0, lockedUntil: null }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        lockedUntil: true,
      },
    });

    if (data.isActive === false) {
      await this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.prisma.systemLog.create({
      data: {
        userId: actorId,
        action: 'USER_UPDATED',
        details: `Zmieniono użytkownika ${target.email} -> rola: ${updated.role}, aktywny: ${updated.isActive}`,
      },
    });

    return updated;
  }

  async getSystemLogs(limit = 100) {
    return this.prisma.systemLog.findMany({
      include: {
        user: { select: { name: true, email: true, role: true } },
        room: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(250, Math.max(10, limit)),
    });
  }

  async getAiMetrics() {
    const logs = await this.prisma.aiQueryLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { name: true, email: true } },
      },
    });

    const avgLatencyMs =
      logs.length > 0
        ? Math.round(
            logs.reduce((acc, item) => acc + item.latencyMs, 0) / logs.length,
          )
        : 0;

    return {
      totalRecent: logs.length,
      avgLatencyMs,
      errorCount: logs.filter((item) => item.status === 'ERROR').length,
      degradedCount: logs.filter((item) => item.status === 'DEGRADED').length,
      recentQueries: logs,
    };
  }
}