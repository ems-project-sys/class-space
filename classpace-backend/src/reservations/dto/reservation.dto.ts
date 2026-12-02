import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateReservationDto {
  @IsString()
  @IsNotEmpty({ message: 'Numer sali jest wymagany.' })
  roomId!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Data musi mieć format RRRR-MM-DD.',
  })
  date!: string;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'Godzina rozpoczęcia musi mieć format HH:mm.',
  })
  startTime!: string;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'Godzina zakończenia musi mieć format HH:mm.',
  })
  endTime!: string;

  @IsString()
  @IsNotEmpty({ message: 'Temat zajęć jest wymagany.' })
  @MinLength(2, { message: 'Temat musi mieć co najmniej 2 znaki.' })
  @MaxLength(160)
  subject!: string;
}

export class CancelReservationDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}