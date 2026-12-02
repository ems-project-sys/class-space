import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma.service';
import { RoomsService } from './rooms.service';

describe('RoomsService', () => {
  let service: RoomsService;
  const prisma = {
    room: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.room.findMany.mockResolvedValue([
      {
        id: '101',
        name: 'Sala komputerowa 101',
        building: 'TO',
        floor: 1,
        type: 'Lab. Komputerowe',
        capacity: 24,
        hasProjector: true,
        equipment: ['Komputery', 'Rzutnik'],
        isActive: true,
      },
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoomsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<RoomsService>(RoomsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns active available rooms mapped from Prisma', async () => {
    const availableRooms = await service.getAvailableRooms(
      '2026-12-10',
      '15:00',
      '16:30',
    );

    expect(availableRooms).toEqual([
      {
        id: '101',
        name: 'Sala komputerowa 101',
        building: 'TO',
        floor: 1,
        type: 'Lab. Komputerowe',
        capacity: 24,
        hasProjector: true,
        equipment: ['Komputery', 'Rzutnik'],
        isActive: true,
        hasIssue: false,
        issueDesc: '',
        bookings: [],
      },
    ]);
    expect(prisma.room.findMany).toHaveBeenCalledWith({
      where: {
        isActive: true,
        issues: { none: { status: { in: ['OPEN', 'IN_PROGRESS'] } } },
        reservations: {
          none: {
            date: '2026-12-10',
            status: 'ACTIVE',
            startTime: { lt: '16:30' },
            endTime: { gt: '15:00' },
          },
        },
      },
      orderBy: [{ floor: 'asc' }, { id: 'asc' }],
    });
  });

  it('builds a daily schedule marking overlapping slots as booked', async () => {
    prisma.room.findUnique.mockResolvedValue({
      id: '104',
      name: 'Laboratorium Inżynierskie',
      building: 'TO',
      floor: 1,
      reservations: [
        {
          id: 'res-1',
          date: '2026-12-10',
          startTime: '09:45',
          endTime: '11:15',
          subject: 'Elektronika',
          user: { name: 'Dr Nowak' },
        },
      ],
      issues: [],
    });

    const schedule = await service.getRoomSchedule('104', '2026-12-10');

    expect(schedule.slots).toHaveLength(8);
    expect(schedule.slots[0].isBooked).toBe(false);
    expect(schedule.slots[1].isBooked).toBe(true);
    expect(schedule.slots[1].subject).toBe('Elektronika');
  });
});