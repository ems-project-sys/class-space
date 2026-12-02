import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import {
  CancelReservationDto,
  CreateReservationDto,
} from './dto/reservation.dto';
import { ReservationsService } from './reservations.service';

@Controller('api/reservations')
@UseGuards(JwtAuthGuard)
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Get('mine')
  findMine(
    @Req() request: AuthenticatedRequest,
    @Query('scope') scope?: 'ACTIVE' | 'HISTORY' | 'ALL',
  ) {
    const normalized =
      scope === 'ACTIVE' || scope === 'HISTORY' || scope === 'ALL'
        ? scope
        : 'ALL';
    return this.reservationsService.findMine(request.user.sub, normalized);
  }

  @Post()
  create(
    @Body() input: CreateReservationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reservationsService.create(input, request.user);
  }

  @Delete(':id')
  cancel(
    @Param('id') id: string,
    @Body() body: CancelReservationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reservationsService.cancel(id, request.user, body?.reason);
  }

  @Get(':id/ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  async exportIcs(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const { filename, content } = await this.reservationsService.generateIcs(
      id,
      request.user,
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  }
}