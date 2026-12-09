import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma.service';

export interface AuthenticatedUser {
  sub: string;
  role?: string;
}

export interface ReportIssueInput {
  roomId: string;
  description: string;
}

export interface ResolveIssueInput {
  resolution: string;
}

@Injectable()
export class IssuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail?: MailService,
  ) {}

  async findAll(status?: string) {
    return this.prisma.issue.findMany({
      where: status && status !== 'ALL' ? { status } : undefined,
      include: {
        room: { select: { id: true, name: true, building: true, floor: true } },
        reporter: { select: { id: true, name: true, email: true } },
        resolver: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
    });
  }

  async report(input: ReportIssueInput, user: AuthenticatedUser) {
    const cleanDesc = input.description.trim();

    try {
      return await this.prisma.$transaction(
        async (transaction) => {
          const room = await transaction.room.findUnique({
            where: { id: input.roomId },
          });

          if (!room) {
            throw new NotFoundException('Nie znaleziono sali.');
          }

          const existingIssue = await transaction.issue.findFirst({
            where: {
              roomId: input.roomId,
              status: { in: ['OPEN', 'IN_PROGRESS'] },
            },
          });

          if (existingIssue) {
            throw new ConflictException(
              'Dla tej sali istnieje już aktywne zgłoszenie.',
            );
          }

          const issue = await transaction.issue.create({
            data: {
              roomId: input.roomId,
              reporterId: user.sub,
              description: cleanDesc,
            },
          });

          await transaction.issueLog.create({
            data: {
              roomId: input.roomId,
              userId: user.sub,
              action: 'REPORT',
              description: cleanDesc,
            },
          });

          await transaction.systemLog.create({
            data: {
              userId: user.sub,
              roomId: input.roomId,
              action: 'ISSUE_REPORTED',
              details: cleanDesc,
            },
          });

          return issue;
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
          'Dla tej sali zgłoszenie zostało już właśnie zarejestrowane.',
        );
      }
      throw error;
    }
  }

  async updateStatus(
    issueId: string,
    status: 'OPEN' | 'IN_PROGRESS',
    user: AuthenticatedUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const issue = await tx.issue.findUnique({ where: { id: issueId } });
      if (!issue) {
        throw new NotFoundException('Nie znaleziono zgłoszenia.');
      }
      if (issue.status === 'CLOSED') {
        throw new ConflictException('Zamkniętego zgłoszenia nie można zmienić.');
      }

      const updated = await tx.issue.update({
        where: { id: issueId },
        data: { status },
      });

      await tx.issueLog.create({
        data: {
          roomId: issue.roomId,
          userId: user.sub,
          action: 'STATUS_CHANGE',
          description: `Zmieniono status usterki na ${status}`,
        },
      });

      return updated;
    });
  }

  async resolve(
    issueId: string,
    input: ResolveIssueInput,
    user: AuthenticatedUser,
  ) {
    const cleanResolution = input.resolution.trim();

    const { updated, roomId, reporterEmail } = await this.prisma.$transaction(
      async (transaction) => {
        const issue = await transaction.issue.findUnique({
          where: { id: issueId },
          include: {
            reporter: { select: { email: true, name: true } },
          },
        });

        if (!issue) {
          throw new NotFoundException('Nie znaleziono zgłoszenia.');
        }

        if (issue.status === 'CLOSED') {
          throw new ConflictException('Zgłoszenie zostało już zamknięte.');
        }

        const resolved = await transaction.issue.update({
          where: { id: issueId },
          data: {
            status: 'CLOSED',
            resolverId: user.sub,
            resolution: cleanResolution,
            resolvedAt: new Date(),
          },
        });

        await transaction.issueLog.create({
          data: {
            roomId: issue.roomId,
            userId: user.sub,
            action: 'RESOLVE',
            description: cleanResolution,
          },
        });

        await transaction.systemLog.create({
          data: {
            userId: user.sub,
            roomId: issue.roomId,
            action: 'ISSUE_RESOLVED',
            details: cleanResolution,
          },
        });

        return {
          updated: resolved,
          roomId: issue.roomId,
          reporterEmail: issue.reporter?.email,
        };
      },
    );

    if (this.mail && reporterEmail) {
      void this.mail.sendMail({
        to: reporterEmail,
        subject: `ClassSpace – Naprawiono usterkę w sali ${roomId}`,
        text: `Zgłoszona usterka w sali ${roomId} została zamknięta.\nOpis naprawy: ${cleanResolution}`,
      });
    }

    return updated;
  }
}