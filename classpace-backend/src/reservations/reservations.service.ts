import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getWarsawDateString } from '../common/utils/date.util';
import { Prisma } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma.service';

export interface CreateReservationInput {
  roomId: string;
  date: string;
  startTime: string;
  endTime: string;
  subject: string;
}

export interface AuthenticatedUser {
  sub: string;
  role: string;
  email?: string;
  name?: string;
}

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail?: MailService,
  ) {}

  async findMine(userId: string, scope: 'ACTIVE' | 'HISTORY' | 'ALL' = 'ALL') {
    const today = getWarsawDateString();

    const where =
      scope === 'ACTIVE'
        ? { userId, status: 'ACTIVE', date: { gte: today } }
        : scope === 'HISTORY'
          ? {
              userId,
              OR: [{ status: 'CANCELLED' }, { date: { lt: today } }],
            }
          : { userId };

    return this.prisma.reservation.findMany({
      where,
      include: {
        room: {
          select: {
            id: true,
            name: true,
            building: true,
            floor: true,
            type: true,
            capacity: true,
            hasProjector: true,
          },
        },
        cancelledBy: {
          select: { id: true, name: true, role: true },
        },
      },
      orderBy: [{ date: 'desc' }, { startTime: 'asc' }],
    });
  }

  async findAllForStaff(filters?: { date?: string; status?: string; roomId?: string }) {
    return this.prisma.reservation.findMany({
      where: {
        ...(filters?.date ? { date: filters.date } : {}),
        ...(filters?.status && filters.status !== 'ALL'
          ? { status: filters.status }
          : {}),
        ...(filters?.roomId ? { roomId: filters.roomId } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        room: {
          select: {
            id: true,
            name: true,
            building: true,
            floor: true,
            type: true,
          },
        },
        cancelledBy: { select: { id: true, name: true } },
      },
      orderBy: [{ date: 'desc' }, { startTime: 'asc' }],
      take: 200,
    });
  }

  async create(input: CreateReservationInput, user: AuthenticatedUser) {
    this.validateDateAndTime(input.date, input.startTime, input.endTime);

    let reservation;
    try {
      reservation = await this.prisma.$transaction(
        async (transaction) => {
          const room = await transaction.room.findUnique({
            where: { id: input.roomId },
          });

          if (!room || !room.isActive) {
            throw new NotFoundException('Sala nie istnieje lub jest wyłączona z użytku.');
          }

          const openIssue = await transaction.issue.findFirst({
            where: {
              roomId: input.roomId,
              status: { in: ['OPEN', 'IN_PROGRESS'] },
            },
          });

          if (openIssue) {
            throw new ConflictException(
              'Sala ma aktywne zgłoszenie serwisowe i jest czasowo zablokowana.',
            );
          }

          const conflictingReservation = await transaction.reservation.findFirst({
            where: {
              roomId: input.roomId,
              date: input.date,
              status: 'ACTIVE',
              startTime: { lt: input.endTime },
              endTime: { gt: input.startTime },
            },
            include: {
              user: { select: { name: true } },
            },
          });

          if (conflictingReservation) {
            throw new ConflictException(
              `Konflikt rezerwacji: sala ${input.roomId} jest już zajęta w godzinach ${conflictingReservation.startTime}–${conflictingReservation.endTime}.`,
            );
          }

          const created = await transaction.reservation.create({
            data: {
              roomId: input.roomId,
              userId: user.sub,
              date: input.date,
              startTime: input.startTime,
              endTime: input.endTime,
              subject: input.subject.trim(),
            },
            include: {
              room: {
                select: {
                  id: true,
                  name: true,
                  building: true,
                  floor: true,
                  type: true,
                  capacity: true,
                  hasProjector: true,
                },
              },
            },
          });

          if ('systemLog' in transaction && transaction.systemLog) {
            await transaction.systemLog.create({
              data: {
                userId: user.sub,
                roomId: input.roomId,
                action: 'RESERVATION_CREATED',
                details: `${input.date} ${input.startTime}-${input.endTime} | ${input.subject.trim()}`,
              },
            });
          }

          if ('notification' in transaction && transaction.notification) {
            await transaction.notification.create({
              data: {
                userId: user.sub,
                message: `Potwierdzono rezerwację sali ${input.roomId} na dzień ${input.date} (${input.startTime}-${input.endTime}).`,
              },
            });
          }

          return created;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'Wykryto równoczesną rezerwację tej sali. Odśwież harmonogram i spróbuj ponownie.',
        );
      }
      throw error;
    }

    if (this.mail && user.email) {
      void this.mail.sendMail({
        to: user.email,
        subject: `ClassSpace – Potwierdzenie rezerwacji sali ${input.roomId}`,
        text: `Zarezerwowano salę ${input.roomId} (budynek TO).\nData: ${input.date}\nGodziny: ${input.startTime} - ${input.endTime}\nTemat: ${input.subject.trim()}`,
      });
    }

    return reservation;
  }

  async cancel(id: string, user: AuthenticatedUser, reason?: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id },
      include: {
        user: { select: { email: true, name: true } },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Nie znaleziono rezerwacji.');
    }

    const canCancelAnyReservation = ['admin', 'portiernia'].includes(user.role);
    if (!canCancelAnyReservation && reservation.userId !== user.sub) {
      throw new ForbiddenException('Nie masz uprawnień do anulowania tej rezerwacji.');
    }

    if (reservation.status !== 'ACTIVE') {
      throw new ConflictException('Ta rezerwacja została już anulowana.');
    }

    const cleanReason = reason?.trim() || null;

    const updated = await this.prisma.reservation.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelledById: user.sub,
        cancelReason: cleanReason,
      },
    });

    if ('systemLog' in this.prisma && this.prisma.systemLog) {
      await this.prisma.systemLog.create({
        data: {
          userId: user.sub,
          roomId: reservation.roomId,
          action: 'RESERVATION_CANCELLED',
          details: `Anulowano rezerwację ${reservation.id} (${reservation.date} ${reservation.startTime}-${reservation.endTime})${cleanReason ? ` | Powód: ${cleanReason}` : ''}`,
        },
      });
    }

    if (this.mail && reservation.user?.email) {
      void this.mail.sendMail({
        to: reservation.user.email,
        subject: `ClassSpace – Anulowano rezerwację sali ${reservation.roomId}`,
        text: `Rezerwacja sali ${reservation.roomId} w dniu ${reservation.date} (${reservation.startTime} - ${reservation.endTime}) została anulowana.${cleanReason ? `\nPowód: ${cleanReason}` : ''}`,
      });
    }

    return updated;
  }

  async generateIcs(id: string, user: AuthenticatedUser): Promise<{ filename: string; content: string }> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id },
      include: {
        room: true,
        user: { select: { name: true, email: true } },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Nie znaleziono rezerwacji.');
    }

    const isStaff = ['admin', 'portiernia'].includes(user.role);
    if (!isStaff && reservation.userId !== user.sub) {
      throw new ForbiddenException('Brak dostępu do tej rezerwacji.');
    }

    const compactDate = reservation.date.replace(/-/g, '');
    const startCompact = `${compactDate}T${reservation.startTime.replace(':', '')}00`;
    const endCompact = `${compactDate}T${reservation.endTime.replace(':', '')}00`;
    const dtStamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');

    const escapeIcs = (val: string) =>
      val
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n');

    const location = `Uniwersytet WSB Merito Gdynia, Budynek ${reservation.room.building}, piętro ${reservation.room.floor}, Sala ${reservation.room.id}`;
    const summary = `${reservation.subject} – Sala ${reservation.room.id}`;
    const description = `Sala: ${reservation.room.id} (${reservation.room.name || reservation.room.type})\nProwadzący: ${reservation.user.name}\nStatus: ${reservation.status}`;

    const content = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ClassSpace//WSB Merito Gdynia//PL',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:classspace-${reservation.id}@wsbmerito.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;TZID=Europe/Warsaw:${startCompact}`,
      `DTEND;TZID=Europe/Warsaw:${endCompact}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `LOCATION:${escapeIcs(location)}`,
      `DESCRIPTION:${escapeIcs(description)}`,
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');

    const safeRoomId = reservation.room.id.replace(/[/\\:*?"<>|]/g, '-');

    return {
      filename: `rezerwacja-sala-${safeRoomId}-${reservation.date}.ics`,
      content,
    };
  }

  private validateDateAndTime(date: string, startTime: string, endTime: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('Data musi mieć format RRRR-MM-DD.');
    }
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      throw new BadRequestException('Godzina musi mieć format HH:mm.');
    }
    if (startTime >= endTime) {
      throw new BadRequestException('Godzina zakończenia musi być późniejsza niż rozpoczęcia.');
    }

    const today = getWarsawDateString();
    if (date < today) {
      throw new BadRequestException('Nie można tworzyć rezerwacji w przeszłości.');
    }
  }
}