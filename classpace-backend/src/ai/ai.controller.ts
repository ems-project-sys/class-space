import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { RateLimit } from '../common/guards/rate-limit.guard';
import { AiService } from './ai.service';

class ParsePromptDto {
  @IsString()
  @MinLength(2, { message: 'Zapytanie jest zbyt krótkie.' })
  @MaxLength(500)
  prompt!: string;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  startTime?: string;

  @IsOptional()
  @IsString()
  endTime?: string;
}

@Controller('api/ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('parse')
  @RateLimit({ limit: 15, windowMs: 60 * 1000, keyPrefix: 'ai-parse' })
  parseQuery(
    @Body() body: ParsePromptDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.aiService.analyzePrompt(body.prompt, request.user.sub, {
      date: body.date,
      startTime: body.startTime,
      endTime: body.endTime,
    });
  }
}