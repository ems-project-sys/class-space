import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsString()
  @IsNotEmpty({ message: 'Imię i nazwisko jest wymagane.' })
  @MinLength(2, { message: 'Imię i nazwisko musi mieć co najmniej 2 znaki.' })
  @MaxLength(100)
  name!: string;

  @IsEmail({}, { message: 'Podaj poprawny adres e-mail.' })
  @MaxLength(150)
  email!: string;

  @IsString()
  @MinLength(8, { message: 'Hasło musi mieć minimum 8 znaków.' })
  @MaxLength(128)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Hasło musi zawierać co najmniej jedną literę i jedną cyfrę.',
  })
  password!: string;
}

export class LoginDto {
  @IsEmail({}, { message: 'Podaj poprawny adres e-mail.' })
  email!: string;

  @IsString()
  @IsNotEmpty({ message: 'Hasło jest wymagane.' })
  password!: string;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Podaj poprawny adres e-mail.' })
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Token resetu jest wymagany.' })
  token!: string;

  @IsString()
  @MinLength(8, { message: 'Nowe hasło musi mieć minimum 8 znaków.' })
  @MaxLength(128)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Hasło musi zawierać co najmniej jedną literę i jedną cyfrę.',
  })
  newPassword!: string;
}

export class SsoExchangeDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  redirectUri?: string;
}