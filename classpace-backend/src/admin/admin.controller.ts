import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../common/guards/roles.guard';
import { CancelReservationDto } from '../reservations/dto/reservation.dto';
import { ReservationsService } from '../reservations/reservations.service';
import { CreateRoomDto, UpdateRoomDto } from '../rooms/dto/room.dto';
import { RoomsService } from '../rooms/rooms.service';
import { AdminService } from './admin.service';

class UpdateUserDto {
  @IsOptional()
  @IsIn(['wykladowca', 'portiernia', 'admin'])
  role?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  unlock?: boolean;
}

@Controller('api/admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly roomsService: RoomsService,
    private readonly reservationsService: ReservationsService,
  ) {}

  @Get('overview')
  @Roles('admin', 'portiernia')
  overview() {
    return this.adminService.getOverview();
  }

  @Get('users')
  @Roles('admin')
  listUsers() {
    return this.adminService.listUsers();
  }

  @Patch('users/:id')
  @Roles('admin')
  updateUser(
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateUser(id, req.user.sub, body);
  }

  @Get('rooms')
  @Roles('admin', 'portiernia')
  listRooms(@Query('date') date?: string) {
    const targetDate = date || new Date().toISOString().slice(0, 10);
    return this.roomsService.getRoomSummaries(targetDate, true);
  }

  @Post('rooms')
  @Roles('admin')
  createRoom(@Body() body: CreateRoomDto, @Req() req: AuthenticatedRequest) {
    return this.roomsService.createRoom(body, req.user.sub);
  }

  @Patch('rooms/:id')
  @Roles('admin')
  updateRoom(
    @Param('id') id: string,
    @Body() body: UpdateRoomDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.roomsService.updateRoom(id, body, req.user.sub);
  }

  @Delete('rooms/:id')
  @Roles('admin')
  deactivateRoom(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.roomsService.deactivateRoom(id, req.user.sub);
  }

  @Get('reservations')
  @Roles('admin', 'portiernia')
  listReservations(
    @Query('date') date?: string,
    @Query('status') status?: string,
    @Query('roomId') roomId?: string,
  ) {
    return this.reservationsService.findAllForStaff({ date, status, roomId });
  }

  @Delete('reservations/:id')
  @Roles('admin', 'portiernia')
  cancelReservation(
    @Param('id') id: string,
    @Body() body: CancelReservationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.reservationsService.cancel(id, req.user, body?.reason);
  }

  @Get('logs')
  @Roles('admin', 'portiernia')
  getLogs(@Query('limit') limit?: string) {
    const parsed = limit ? Number.parseInt(limit, 10) : 100;
    return this.adminService.getSystemLogs(Number.isNaN(parsed) ? 100 : parsed);
  }

  @Get('ai-metrics')
  @Roles('admin')
  getAiMetrics() {
    return this.adminService.getAiMetrics();
  }
}