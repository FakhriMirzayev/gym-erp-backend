import { IsString, Matches } from 'class-validator';

/** Path parameter validator for CUID2 identifiers. */
export class IdParamDto {
  @IsString()
  @Matches(/^[a-z0-9]{20,32}$/, { message: 'id must be a valid identifier' })
  id!: string;
}
