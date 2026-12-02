import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { HealthController } from './health.controller';
import { IssuesModule } from './issues/issues.module';
import { MailModule } from './mail/mail.module';
import { PrismaModule } from './prisma.module';
import { ReservationsModule } from './reservations/reservations.module';
import { RoomsModule } from './rooms/rooms.module';

const validateConfig = (config: Record<string, unknown>) => {
  for (const key of ['DATABASE_URL', 'JWT_SECRET']) {
    if (typeof config[key] !== 'string' || config[key] === '') {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  }

  return {
    ...config,
    FRONTEND_URL: config.FRONTEND_URL || 'http://localhost:5173',
    PORT: Number(config.PORT || 3000),
  };
};

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateConfig,
    }),
    PrismaModule,
    MailModule,
    AuthModule,
    RoomsModule,
    ReservationsModule,
    IssuesModule,
    AiModule,
    AdminModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule {}