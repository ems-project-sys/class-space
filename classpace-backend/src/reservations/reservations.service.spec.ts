import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ReservationsService } from './reservations.service';

describe('ReservationsService', () => {
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const transaction = {
    room: { findUnique: jest.fn() },
    issue: { findFirst: jest.fn() },
    reservation: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    systemLog: { create: jest.fn() },
    notification: { create: jest.fn() },
  };

  const prisma = {
    $transaction: jest.fn(),
    reservation: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    systemLog: {
      create: jest.fn(),
    },
  };

  const user = {
    sub: 'user-1',
    role: 'wykladowca',
    email: 'wykladowca@wsb.pl',
    name: 'Jan Kowalski',
  };

  let service: ReservationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );
    transaction.room.findUnique.mockResolvedValue({
      id: '104',
      isActive: true,
    });
    transaction.issue.findFirst.mockResolvedValue(null);
    transaction.reservation.findFirst.mockResolvedValue(null);
    transaction.reservation.create.mockResolvedValue({
      id: 'reservation-1',
      roomId: '104',
    });
    transaction.systemLog.create.mockResolvedValue({ id: 'log-1' });
    transaction.notification.create.mockResolvedValue({ id: 'notif-1' });
    prisma.systemLog.create.mockResolvedValue({ id: 'log-2' });

    service = new ReservationsService(prisma as never);
  });

  it('creates a reservation when the room is available', async () => {
    const result = await service.create(
      {
        roomId: '104',
        date: futureDate,
        startTime: '10:00',
        endTime: '11:30',
        subject: 'Algorytmy i struktury danych',
      },
      user,
    );

    expect(result).toEqual({ id: 'reservation-1', roomId: '104' });
    expect(transaction.reservation.create).toHaveBeenCalled();
  });

  it('rejects a reservation in the past', async () => {
    await expect(
      service.create(
        {
          roomId: '104',
          date: '2020-01-01',
          startTime: '10:00',
          endTime: '11:30',
          subject: 'Historia',
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a reservation that overlaps an active reservation', async () => {
    transaction.reservation.findFirst.mockResolvedValue({
      id: 'existing',
      startTime: '10:00',
      endTime: '11:30',
    });

    await expect(
      service.create(
        {
          roomId: '104',
          date: futureDate,
          startTime: '11:00',
          endTime: '12:00',
          subject: 'Konflikt',
        },
        user,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a reservation for a room with an open issue', async () => {
    transaction.issue.findFirst.mockResolvedValue({ id: 'issue-1' });

    await expect(
      service.create(
        {
          roomId: '104',
          date: futureDate,
          startTime: '10:00',
          endTime: '11:30',
          subject: 'Laboratorium',
        },
        user,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('allows the reservation owner to cancel with a reason', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'reservation-1',
      roomId: '104',
      userId: 'user-1',
      date: futureDate,
      startTime: '10:00',
      endTime: '11:30',
      status: 'ACTIVE',
      user: { email: 'wykladowca@wsb.pl', name: 'Jan Kowalski' },
    });
    prisma.reservation.update.mockResolvedValue({
      id: 'reservation-1',
      status: 'CANCELLED',
      cancelReason: 'Zmiana planu',
    });

    await expect(
      service.cancel('reservation-1', user, 'Zmiana planu'),
    ).resolves.toEqual({
      id: 'reservation-1',
      status: 'CANCELLED',
      cancelReason: 'Zmiana planu',
    });
  });

  it('rejects cancellation by another lecturer', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'reservation-1',
      roomId: '104',
      userId: 'another-user',
      status: 'ACTIVE',
      user: { email: 'other@wsb.pl', name: 'Inny' },
    });

    await expect(service.cancel('reservation-1', user)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('generates valid iCalendar (.ics) export for the owner', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'res-ics',
      userId: 'user-1',
      date: futureDate,
      startTime: '09:45',
      endTime: '11:15',
      subject: 'Programowanie',
      status: 'ACTIVE',
      room: {
        id: '110/111',
        name: 'Pracownia do projektowania aplikacji',
        building: 'TO',
        floor: 1,
        type: 'Lab. Komputerowe',
      },
      user: { name: 'Jan Kowalski', email: 'wykladowca@wsb.pl' },
    });

    const ics = await service.generateIcs('res-ics', user);

    expect(ics.filename).toContain('110-111');
    expect(ics.content).toContain('BEGIN:VCALENDAR');
    expect(ics.content).toContain('BEGIN:VEVENT');
    expect(ics.content).toContain('Budynek TO');
  });
});