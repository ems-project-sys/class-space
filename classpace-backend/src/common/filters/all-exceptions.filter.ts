import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { PrismaService } from '../../prisma.service';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { user?: { sub?: string } }>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse = isHttpException ? exception.getResponse() : null;
    let message: string | string[] = 'Wystąpił nieoczekiwany błąd serwera.';

    if (typeof exceptionResponse === 'string') {
      message = exceptionResponse;
    } else if (
      exceptionResponse &&
      typeof exceptionResponse === 'object' &&
      'message' in exceptionResponse
    ) {
      const extracted = (exceptionResponse as { message?: unknown }).message;
      if (typeof extracted === 'string' || Array.isArray(extracted)) {
        message = extracted as string | string[];
      }
    }

    const logDetails = JSON.stringify({
      method: request.method,
      path: request.originalUrl || request.url,
      status,
      message,
    });

    if (status >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`${request.method} ${request.url} -> ${status}`, stack);
      await this.recordCriticalError(request.user?.sub, logDetails);
      await this.sendAlertWebhook(request.method, request.url, status, message);
    } else if (status === 401 || status === 403 || status === 429) {
      this.logger.warn(`${request.method} ${request.url} -> ${status}`);
    }

    response.status(status).json({
      statusCode: status,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }

  private async recordCriticalError(userId: string | undefined, details: string) {
    try {
      await this.prisma.systemLog.create({
        data: {
          userId: userId || null,
          action: 'SYSTEM_ERROR',
          details: details.slice(0, 1000),
        },
      });
    } catch {
      this.logger.error('Failed to persist SYSTEM_ERROR in SystemLog.');
    }
  }

  private async sendAlertWebhook(
    method: string,
    url: string,
    status: number,
    message: string | string[],
  ) {
    const webhookUrl = this.config.get<string>('ALERT_WEBHOOK_URL');
    if (!webhookUrl) return;

    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `[ClassSpace ALERT ${status}] ${method} ${url}: ${Array.isArray(message) ? message.join(', ') : message}`,
          timestamp: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      this.logger.warn('Alert webhook delivery failed.');
    }
  }
}