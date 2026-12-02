import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../common/guards/roles.guard';
import {
  ReportIssueDto,
  ResolveIssueDto,
  UpdateIssueStatusDto,
} from './dto/issue.dto';
import { IssuesService } from './issues.service';

@Controller('api/issues')
@UseGuards(JwtAuthGuard, RolesGuard)
export class IssuesController {
  constructor(private readonly issuesService: IssuesService) {}

  @Get()
  @Roles('admin', 'portiernia')
  findAll(@Query('status') status?: string) {
    return this.issuesService.findAll(status);
  }

  @Post()
  report(
    @Body() input: ReportIssueDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.issuesService.report(input, request.user);
  }

  @Patch(':id/status')
  @Roles('admin', 'portiernia')
  updateStatus(
    @Param('id') id: string,
    @Body() input: UpdateIssueStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.issuesService.updateStatus(id, input.status, request.user);
  }

  @Patch(':id/resolve')
  @Roles('admin', 'portiernia')
  resolve(
    @Param('id') id: string,
    @Body() input: ResolveIssueDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.issuesService.resolve(id, input, request.user);
  }
}