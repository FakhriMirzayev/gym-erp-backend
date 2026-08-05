import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { ErrorCode, type ApiErrorResponse, type ApiErrorDetail } from '@gym-erp/shared';
import { AppException } from '../errors/app.exception';
import { AppLogger } from '../../core/logger/app-logger.service';
import { RequestContextService } from '../../core/context/request-context.service';
import { AppConfigService } from '../../core/config/app-config.service';

/**
 * Single exit point for every error leaving the API.
 *
 * Production responses never carry stack traces, ORM messages or SQL. The
 * caller gets a code and a trace id; the detail stays in the logs.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(
    private readonly logger: AppLogger,
    private readonly context: RequestContextService,
    private readonly config: AppConfigService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const traceId = this.context.requestId;
    const mapped = this.map(exception);

    if (mapped.statusCode >= 500) {
      this.logger.error(
        mapped.logMessage,
        exception instanceof Error ? exception.stack : undefined,
        'ExceptionFilter',
      );
    } else if (mapped.statusCode === 401 || mapped.statusCode === 403) {
      this.logger.warn(mapped.logMessage, 'ExceptionFilter');
    } else {
      this.logger.debug(mapped.logMessage, 'ExceptionFilter');
    }

    const body: ApiErrorResponse = {
      statusCode: mapped.statusCode,
      code: mapped.code,
      message: this.config.isProduction && mapped.statusCode >= 500
        ? 'Internal server error'
        : mapped.message,
      details: mapped.details,
      traceId,
      timestamp: new Date().toISOString(),
    };

    res.status(mapped.statusCode).json(body);
  }

  private map(exception: unknown): {
    statusCode: number;
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    logMessage: string;
  } {
    if (exception instanceof AppException) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        details: exception.details,
        logMessage: `${exception.code}: ${exception.message}`,
      };
    }

    if (exception instanceof ThrottlerException) {
      return {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.RATE_LIMITED,
        message: 'Too many requests',
        logMessage: 'Rate limit exceeded',
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      return {
        statusCode: status,
        code: this.codeForStatus(status),
        message: extractMessage(response) ?? exception.message,
        details: extractDetails(response),
        logMessage: `HttpException ${status}: ${exception.message}`,
      };
    }

    // Prisma errors are never surfaced verbatim: they leak table and column
    // names. They are translated to a generic code and logged in full.
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Resource already exists',
          logMessage: `Prisma P2002 unique constraint: ${JSON.stringify(exception.meta)}`,
        };
      }
      if (exception.code === 'P2025') {
        return {
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Resource not found',
          logMessage: `Prisma P2025 record not found: ${JSON.stringify(exception.meta)}`,
        };
      }
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Database error',
        logMessage: `Prisma ${exception.code}: ${exception.message}`,
      };
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Database error',
        logMessage: `Prisma validation error: ${exception.message}`,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Internal server error',
      logMessage:
        exception instanceof Error
          ? `Unhandled ${exception.name}: ${exception.message}`
          : `Unhandled non-error thrown: ${String(exception)}`,
    };
  }

  private codeForStatus(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return ErrorCode.VALIDATION_FAILED;
      case HttpStatus.UNAUTHORIZED:
        return ErrorCode.UNAUTHENTICATED;
      case HttpStatus.FORBIDDEN:
        return ErrorCode.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ErrorCode.NOT_FOUND;
      case HttpStatus.CONFLICT:
        return ErrorCode.CONFLICT;
      case HttpStatus.PAYLOAD_TOO_LARGE:
        return ErrorCode.PAYLOAD_TOO_LARGE;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ErrorCode.RATE_LIMITED;
      default:
        return ErrorCode.INTERNAL_ERROR;
    }
  }
}

function extractMessage(response: unknown): string | undefined {
  if (typeof response === 'string') return response;
  if (response && typeof response === 'object') {
    const message = (response as { message?: unknown }).message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return 'Validation failed';
  }
  return undefined;
}

function extractDetails(response: unknown): ApiErrorDetail[] | undefined {
  if (!response || typeof response !== 'object') return undefined;
  const message = (response as { message?: unknown }).message;
  if (!Array.isArray(message)) return undefined;
  return message
    .filter((m): m is string => typeof m === 'string')
    .map((m) => ({ code: 'INVALID', message: m }));
}
