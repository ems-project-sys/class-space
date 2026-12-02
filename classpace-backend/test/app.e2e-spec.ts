import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma.service';

describe('ClassSpace Full User Flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const uniqueSuffix = Date.now();
  const testEmail = `e2e.lecturer.${uniqueSuffix}@wsb.pl`;
  const testPassword = 'Password123';
  const testRoomId = '213';
  const futureDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  let accessToken = '';
  let reservationId = '';
  let createdUserId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    await prisma.room.upsert({
      where: { id: testRoomId },
      update: { isActive: true },
      create: {
        id: testRoomId,
        name: 'Sala dydaktyczna 213',
        building: 'TO',
        floor: 2,
        type: 'Sala Ćwiczeniowa',
        capacity: 30,
        hasProjector: true,
        equipment: ['Rzutnik'],
        isActive: true,
      },
    });
  });

  afterAll(async () => {
    if (createdUserId) {
      await prisma.aiQueryLog.deleteMany({ where: { userId: createdUserId } });
      await prisma.notification.deleteMany({ where: { userId: createdUserId } });
      await prisma.systemLog.deleteMany({ where: { userId: createdUserId } });
      await prisma.reservation.deleteMany({ where: { userId: createdUserId } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: createdUserId } });
      await prisma.session.deleteMany({ where: { userId: createdUserId } });
      await prisma.user.deleteMany({ where: { id: createdUserId } });
    }
    await app.close();
  });

  it('GET /health reports database up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
  });

  it('POST /api/auth/register rejects weak password (400)', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Test', email: testEmail, password: 'weak' })
      .expect(400);
  });

  it('POST /api/auth/register creates account and returns tokens (201)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        name: 'E2E Wykładowca',
        email: testEmail,
        password: testPassword,
      })
      .expect(201);

    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.user.role).toBe('wykladowca');
    accessToken = res.body.accessToken;
    createdUserId = res.body.user.id;
  });

  it('POST /api/auth/login authenticates the user (201)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: testEmail, password: testPassword })
      .expect(201);

    accessToken = res.body.accessToken;
    expect(accessToken).toBeDefined();
  });

  it('GET /api/admin/users blocks lecturer role with 403 Forbidden', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
  });

  it('POST /api/reservations books a room and rejects overlapping conflict (409)', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/reservations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        roomId: testRoomId,
        date: futureDate,
        startTime: '11:30',
        endTime: '13:00',
        subject: 'E2E Test Zajęć',
      })
      .expect(201);

    reservationId = createRes.body.id;
    expect(reservationId).toBeDefined();

    await request(app.getHttpServer())
      .post('/api/reservations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        roomId: testRoomId,
        date: futureDate,
        startTime: '12:00',
        endTime: '13:30',
        subject: 'E2E Konflikt',
      })
      .expect(409);
  });

  it('GET /api/reservations/:id/ics exports valid iCalendar file', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/reservations/${reservationId}/ics`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.text).toContain('BEGIN:VCALENDAR');
    expect(res.text).toContain('E2E Test');
  });

  it('DELETE /api/reservations/:id cancels reservation with reason', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/reservations/${reservationId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Zakończenie testu E2E' })
      .expect(200);

    expect(res.body.status).toBe('CANCELLED');
    expect(res.body.cancelReason).toBe('Zakończenie testu E2E');
  });
});