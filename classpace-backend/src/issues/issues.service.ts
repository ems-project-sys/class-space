import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
      where:
        status && status !== 'ALL' ? { status } : undefined,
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
    const room = await this.prisma.room.findUnique({
      where: { id: input.roomId },
    });

    if (!room) {
      throw new NotFoundException('Nie znaleziono sali.');
    }

    const existingIssue = await this.prisma.issue.findFirst({
      where: {
        roomId: input.roomId,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      },
    });

    if (existingIssue) {
      throw new ConflictException('Dla tej sali istnieje już aktywne zgłoszenie.');
    }

    return this.prisma.$transaction(async (transaction) => {
      const issue = await transaction.issue.create({
        data: {
          roomId: input.roomId,
          reporterId: user.sub,
          description: input.description.trim(),
        },
      });

      await transaction.issueLog.create({
        data: {
          roomId: input.roomId,
          userId: user.sub,
          action: 'REPORT',
          description: input.description.trim(),
        },
      });

      await transaction.systemLog.create({
        data: {
          userId: user.sub,
          roomId: input.roomId,
          action: 'ISSUE_REPORTED',
          details: input.description.trim(),
        },
      });

      return issue;
    });
  }

  async updateStatus(
    issueId: string,
    status: 'OPEN' | 'IN_PROGRESS',
    user: AuthenticatedUser,
  ) {
    const issue = await this.prisma.issue.findUnique({ where: { id: issueId } });
    if (!issue) {
      throw new NotFoundException('Nie znaleziono zgłoszenia.');
    }
    if (issue.status === 'CLOSED') {
      throw new ConflictException('Zamkniętego zgłoszenia nie można zmienić.');
    }

    return this.prisma.$transaction(async (tx) => {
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
    const issue = await this.prisma.issue.findUnique({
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

    const resolvedIssue = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.issue.update({
        where: { id: issueId },
        data: {
          status: 'CLOSED',
          resolverId: user.sub,
          resolution: input.resolution.trim(),
          resolvedAt: new Date(),
        },
      });

      await transaction.issueLog.create({
        data: {
          roomId: issue.roomId,
          userId: user.sub,
          action: 'RESOLVE',
          description: input.resolution.trim(),
        },
      });

      await transaction.systemLog.create({
        data: {
          userId: user.sub,
          roomId: issue.roomId,
          action: 'ISSUE_RESOLVED',
          details: input.resolution.trim(),
        },
      });

      return updated;
    });

    if (this.mail && issue.reporter?.email) {
      void this.mail.sendMail({
        to: issue.reporter.email,
        subject: `ClassSpace – Naprawiono usterkę w sali ${issue.roomId}`,
        text: `Zgłoszona usterka w sali ${issue.roomId} została zamknięta.\nOpis naprawy: ${input.resolution.trim()}`,
      });
    }

    return resolvedIssue;
  }
}