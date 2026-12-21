import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { BusinessException } from '../exceptions/business.exception.js';
import { ErrorCode } from '../exceptions/error-codes.enum.js';

interface HttpExceptionResponseBody {
  message?: string | string[];
  error?: string;
  code?: number;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let httpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: number = ErrorCode.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';

    if (exception instanceof BusinessException) {
      httpStatus = exception.getStatus();
      code = exception.code;
      const body = exception.getResponse() as HttpExceptionResponseBody;
      message =
        typeof body.message === 'string' ? body.message : exception.message;
    } else if (exception instanceof HttpException) {
      httpStatus = exception.getStatus();
      code = this.mapHttpStatusToErrorCode(httpStatus);
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const body = exceptionResponse as HttpExceptionResponseBody;
        if (Array.isArray(body.message)) {
          message = body.message.join('; ');
        } else if (typeof body.message === 'string') {
          message = body.message;
        } else {
          message = exception.message;
        }
      }
    } else if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2020', 'P2023', 'P2000', 'P2002', 'P2025'].includes(exception.code)
    ) {
      httpStatus =
        exception.code === 'P2002'
          ? 409
          : exception.code === 'P2025'
            ? 404
            : 400;
      code =
        httpStatus === 404
          ? ErrorCode.RESOURCE_NOT_FOUND
          : ErrorCode.VALIDATION_ERROR;
      message =
        httpStatus === 409
          ? 'Dữ liệu bị trùng'
          : httpStatus === 404
            ? 'Không tìm thấy dữ liệu'
            : 'Giá trị dữ liệu không hợp lệ';
    } else {
      this.logger.error(
        'Unhandled exception',
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(httpStatus).json({
      code,
      message,
      data: null,
    });
  }

  private mapHttpStatusToErrorCode(status: number): ErrorCode {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return ErrorCode.VALIDATION_ERROR;
      case HttpStatus.UNAUTHORIZED:
        return ErrorCode.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return ErrorCode.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ErrorCode.RESOURCE_NOT_FOUND;
      default:
        return ErrorCode.INTERNAL_SERVER_ERROR;
    }
  }
}
