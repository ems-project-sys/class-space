import { IsIn, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ReportIssueDto {
  @IsString()
  @IsNotEmpty({ message: 'Numer sali jest wymagany.' })
  roomId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Opis usterki jest wymagany.' })
  @MinLength(5, { message: 'Opis usterki musi mieć co najmniej 5 znaków.' })
  @MaxLength(500)
  description!: string;
}

export class UpdateIssueStatusDto {
  @IsIn(['OPEN', 'IN_PROGRESS'], {
    message: 'Dozwolone statusy to OPEN lub IN_PROGRESS.',
  })
  status!: 'OPEN' | 'IN_PROGRESS';
}

export class ResolveIssueDto {
  @IsString()
  @IsNotEmpty({ message: 'Opis naprawy jest wymagany.' })
  @MinLength(3, { message: 'Opis naprawy musi mieć co najmniej 3 znaki.' })
  @MaxLength(500)
  resolution!: string;
}