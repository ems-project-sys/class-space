import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import type { CreateRoomDto, UpdateRoomDto } from './dto/room.dto';

export interface Booking {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  bookedBy: string;
  subject: string;
}

export interface Room {
  id: string;
  name: string;
  building: string;
  floor: number;
  type: string;
  capacity: number;
  hasProjector: boolean;
  equipment: string[];
  isActive: boolean;
  hasIssue: boolean;
  issueDesc: string;
  bookings: Booking[];
}

export interface RoomSummary extends Room {
  isBooked: boolean;
  bookedBy: string;
  subject: string;
  time: string;
  issueId?: string;
  issueStatus?: string;
  reservationId?: string;
}

export interface ScheduleSlot {
  startTime: string;
  endTime: string;
  isBooked: boolean;
  subject?: string;
  bookedBy?: string;
}

export interface RoomSchedule {
  roomId: string;
  roomName: string;
  building: string;
  floor: number;
  date: string;
  hasIssue: boolean;
  issueDesc: string;
  slots: ScheduleSlot[];
  reservations: Booking[];
}

const STANDARD_SLOTS: Array<[string, string]> = [
  ['08:00', '09:30'],
  ['09:45', '11:15'],
  ['11:30', '13:00'],
  ['13:15', '14:45'],
  ['15:00', '16:30'],
  ['16:45', '18:15'],
  ['18:30', '20:00'],
  ['20:15', '21:45'],
];

const compareRooms = (a: { floor: number; id: string }, b: { floor: number; id: string }) =>
  a.floor - b.floor || a.id.localeCompare(b.id, 'pl', { numeric: true });

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAvailableRooms(
    targetDate: string,
    targetStartTime: string,
    targetEndTime: string,
    filters?: {
      floor?: number;
      minCapacity?: number;
      needsProjector?: boolean;
      type?: string;
      equipmentKeyword?: string;
    },
  ): Promise<Room[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      throw new BadRequestException('Data musi mieć format RRRR-MM-DD.');
    }
    if (
      !/^\d{2}:\d{2}$/.test(targetStartTime) ||
      !/^\d{2}:\d{2}$/.test(targetEndTime) ||
      targetStartTime >= targetEndTime
    ) {
      throw new BadRequestException('Nieprawidłowy przedział godzinowy.');
    }

    const rooms = await this.prisma.room.findMany({
      where: {
        isActive: true,
        ...(typeof filters?.floor === 'number' ? { floor: filters.floor } : {}),
        ...(typeof filters?.minCapacity === 'number'
          ? { capacity: { gte: filters.minCapacity } }
          : {}),
        ...(filters?.needsProjector ? { hasProjector: true } : {}),
        issues: {
          none: {
            status: { in: ['OPEN', 'IN_PROGRESS'] },
          },
        },
        reservations: {
          none: {
            date: targetDate,
            status: 'ACTIVE',
            startTime: { lt: targetEndTime },
            endTime: { gt: targetStartTime },
          },
        },
      },
      orderBy: [{ floor: 'asc' }, { id: 'asc' }],
    });

    const filtered = rooms
      .filter((room) => {
        if (filters?.type) {
          const needle = filters.type.toLocaleLowerCase('pl-PL');
          const haystack = `${room.type} ${room.name}`.toLocaleLowerCase('pl-PL');
          if (!haystack.includes(needle)) {
            return false;
          }
        }
        if (filters?.equipmentKeyword) {
          const needle = filters.equipmentKeyword.toLocaleLowerCase('pl-PL');
          const haystack = `${room.name} ${room.type} ${room.equipment.join(' ')}`.toLocaleLowerCase('pl-PL');
          if (!haystack.includes(needle)) {
            return false;
          }
        }
        return true;
      })
      .sort(compareRooms);

    return filtered.map((room) => ({
      id: room.id,
      name: room.name || `Sala ${room.id}`,
      building: room.building,
      floor: room.floor,
      type: room.type,
      capacity: room.capacity,
      hasProjector: room.hasProjector,
      equipment: room.equipment,
      isActive: room.isActive,
      hasIssue: false,
      issueDesc: '',
      bookings: [],
    }));
  }

  async getRoomSummaries(
    targetDate: string,
    includeInactive = false,
  ): Promise<RoomSummary[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      throw new BadRequestException('Data musi mieć format RRRR-MM-DD.');
    }

    const rooms = await this.prisma.room.findMany({
      where: includeInactive ? undefined : { isActive: true },
      include: {
        reservations: {
          where: {
            date: targetDate,
            status: 'ACTIVE',
          },
          include: {
            user: {
              select: { name: true },
            },
          },
          orderBy: { startTime: 'asc' },
        },
        issues: {
          where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ floor: 'asc' }, { id: 'asc' }],
    });

    return rooms.sort(compareRooms).map((room) => {
      const reservation = room.reservations[0];
      const issue = room.issues[0];

      return {
        id: room.id,
        name: room.name || `Sala ${room.id}`,
        building: room.building,
        floor: room.floor,
        type: room.type,
        capacity: room.capacity,
        hasProjector: room.hasProjector,
        equipment: room.equipment,
        isActive: room.isActive,
        hasIssue: Boolean(issue),
        issueDesc: issue?.description || '',
        issueId: issue?.id,
        issueStatus: issue?.status,
        bookings: room.reservations.map((res) => ({
          id: res.id,
          date: res.date,
          startTime: res.startTime,
          endTime: res.endTime,
          bookedBy: res.user.name,
          subject: res.subject,
        })),
        isBooked: room.reservations.length > 0,
        reservationId: reservation?.id,
        bookedBy: reservation?.user.name || '',
        subject: reservation?.subject || '',
        time: reservation
          ? `${reservation.startTime} - ${reservation.endTime}`
          : '',
      };
    });
  }

  async getRoomSchedule(roomId: string, date: string): Promise<RoomSchedule> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('Data musi mieć format RRRR-MM-DD.');
    }

    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      include: {
        reservations: {
          where: { date, status: 'ACTIVE' },
          include: { user: { select: { name: true } } },
          orderBy: { startTime: 'asc' },
        },
        issues: {
          where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!room) {
      throw new NotFoundException('Nie znaleziono sali.');
    }

    const reservations: Booking[] = room.reservations.map((res) => ({
      id: res.id,
      date: res.date,
      startTime: res.startTime,
      endTime: res.endTime,
      bookedBy: res.user.name,
      subject: res.subject,
    }));

    const slots: ScheduleSlot[] = STANDARD_SLOTS.map(([slotStart, slotEnd]) => {
      const overlap = reservations.find(
        (res) => res.startTime < slotEnd && res.endTime > slotStart,
      );
      return {
        startTime: slotStart,
        endTime: slotEnd,
        isBooked: Boolean(overlap),
        subject: overlap?.subject,
        bookedBy: overlap?.bookedBy,
      };
    });

    const issue = room.issues[0];

    return {
      roomId: room.id,
      roomName: room.name || `Sala ${room.id}`,
      building: room.building,
      floor: room.floor,
      date,
      hasIssue: Boolean(issue),
      issueDesc: issue?.description || '',
      slots,
      reservations,
    };
  }

  async createRoom(dto: CreateRoomDto, actorId: string) {
    const id = dto.id.trim();
    const existing = await this.prisma.room.findUnique({ where: { id } });
    if (existing) {
      throw new ConflictException(`Sala o numerze ${id} już istnieje.`);
    }

    const room = await this.prisma.room.create({
      data: {
        id,
        name: dto.name.trim(),
        building: dto.building?.trim() || 'TO',
        floor: dto.floor,
        type: dto.type.trim(),
        capacity: dto.capacity,
        hasProjector: dto.hasProjector,
        equipment: dto.equipment ?? [],
        isActive: dto.isActive ?? true,
      },
    });

    await this.prisma.systemLog.create({
      data: {
        userId: actorId,
        roomId: room.id,
        action: 'ROOM_CREATED',
        details: `Dodano salę ${room.id} (${room.name})`,
      },
    });

    return room;
  }

  async updateRoom(roomId: string, dto: UpdateRoomDto, actorId: string) {
    const existing = await this.prisma.room.findUnique({
      where: { id: roomId },
    });
    if (!existing) {
      throw new NotFoundException('Nie znaleziono sali.');
    }

    const updated = await this.prisma.room.update({
      where: { id: roomId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.building !== undefined ? { building: dto.building.trim() } : {}),
        ...(dto.floor !== undefined ? { floor: dto.floor } : {}),
        ...(dto.type !== undefined ? { type: dto.type.trim() } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.hasProjector !== undefined
          ? { hasProjector: dto.hasProjector }
          : {}),
        ...(dto.equipment !== undefined ? { equipment: dto.equipment } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.prisma.systemLog.create({
      data: {
        userId: actorId,
        roomId: updated.id,
        action: 'ROOM_UPDATED',
        details: `Zaktualizowano salę ${updated.id} (aktywna: ${updated.isActive})`,
      },
    });

    return updated;
  }

  async deactivateRoom(roomId: string, actorId: string) {
    const existing = await this.prisma.room.findUnique({
      where: { id: roomId },
    });
    if (!existing) {
      throw new NotFoundException('Nie znaleziono sali.');
    }

    const updated = await this.prisma.room.update({
      where: { id: roomId },
      data: { isActive: false },
    });

    await this.prisma.systemLog.create({
      data: {
        userId: actorId,
        roomId: updated.id,
        action: 'ROOM_DEACTIVATED',
        details: `Wyłączono salę ${updated.id} z rezerwacji`,
      },
    });

    return updated;
  }
}