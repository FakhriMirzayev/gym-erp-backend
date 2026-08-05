import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode, type ApiErrorDetail } from '@gym-erp/shared';

/**
 * Application exception carrying a stable machine-readable code.
 *
 * `message` is a developer-facing English fallback and is not shown to users:
 * the frontend renders Azerbaijani text keyed off `code`.
 */
export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode | string,
    status: HttpStatus,
    message: string,
    readonly details?: ApiErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }

  static badRequest(code: ErrorCode, message: string, details?: ApiErrorDetail[]) {
    return new AppException(code, HttpStatus.BAD_REQUEST, message, details);
  }
  static unauthorized(code: ErrorCode, message: string) {
    return new AppException(code, HttpStatus.UNAUTHORIZED, message);
  }
  static forbidden(code: ErrorCode, message: string, details?: ApiErrorDetail[]) {
    return new AppException(code, HttpStatus.FORBIDDEN, message, details);
  }
  static notFound(code: ErrorCode, message: string) {
    return new AppException(code, HttpStatus.NOT_FOUND, message);
  }
  static conflict(code: ErrorCode, message: string, details?: ApiErrorDetail[]) {
    return new AppException(code, HttpStatus.CONFLICT, message, details);
  }
  static tooManyRequests(code: ErrorCode, message: string) {
    return new AppException(code, HttpStatus.TOO_MANY_REQUESTS, message);
  }
  static internal(message: string) {
    return new AppException(
      ErrorCode.INTERNAL_ERROR,
      HttpStatus.INTERNAL_SERVER_ERROR,
      message,
    );
  }
}
