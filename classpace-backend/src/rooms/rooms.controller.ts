import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { getWarsawDateString } from '../common/utils/date.util';
import {
  Room,
  RoomSchedule,
  RoomSummary,
  RoomsService,
} from './rooms.service';

@Controller('api/rooms')
@UseGuards(JwtAuthGuard)
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  getRoomSummaries(@Query('date') date?: string): Promise<RoomSummary[]> {
    const targetDate = date || getWarsawDateString();
    return this.roomsService.getRoomSummaries(targetDate);
  }

  @Get('available')
  getAvailableRooms(
    @Query('date') date: string,
    @Query('startTime') startTime: string,
    @Query('endTime') endTime: string,
    @Query('floor') floor?: string,
    @Query('minCapacity') minCapacity?: string,
    @Query('needsProjector') needsProjector?: string,
    @Query('type') type?: string,
    @Query('equipment') equipment?: string,
  ): Promise<Room[]> {
    if (!date || !startTime || !endTime) {
      return Promise.resolve([]);
    }
    const parsedFloor =
      floor !== undefined && floor !== '' ? Number.parseInt(floor, 10) : undefined;
    const parsedCapacity =
      minCapacity !== undefined && minCapacity !== ''
        ? Number.parseInt(minCapacity, 10)
        : undefined;

    return this.roomsService.getAvailableRooms(date, startTime, endTime, {
      floor: Number.isNaN(parsedFloor) ? undefined : parsedFloor,
      minCapacity: Number.isNaN(parsedCapacity) ? undefined : parsedCapacity,
      needsProjector: needsProjector === 'true',
      type: type || undefined,
      equipmentKeyword: equipment || undefined,
    });
  }

  @Get(':id/schedule')
  getRoomSchedule(
    @Param('id') id: string,
    @Query('date') date?: string,
  ): Promise<RoomSchedule> {
    const targetDate = date || getWarsawDateString();
    return this.roomsService.getRoomSchedule(id, targetDate);
  }
}