import { ValidateIf } from 'class-validator';
import { IsString } from 'class-validator';

export class LogoutDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  refreshToken?: string;
}
