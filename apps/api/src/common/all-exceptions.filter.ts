import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { captureException } from './sentry.js';

/**
 * Global exception filter: preserves Nest's normal HTTP error responses, but
 * adds (1) structured JSON logging for every error and (2) Sentry reporting
 * for 5xx / unexpected errors (client 4xx validation errors are not reported).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const body =
      exception instanceof HttpException
        ? exception.getResponse()
        : { statusCode: status, message: 'Internal server error' };

    // Structured log line for every error (searchable in prod log tooling).
    const logPayload = {
      status,
      method: req.method,
      path: req.url,
      message:
        exception instanceof Error ? exception.message : String(exception),
    };
    if (status >= 500) {
      this.logger.error(JSON.stringify(logPayload));
      // Only report server-side failures — not routine 4xx validation.
      captureException(exception, {
        route: req.url,
        method: req.method,
        status,
      });
    } else {
      this.logger.warn(JSON.stringify(logPayload));
    }

    res.status(status).json(body);
  }
}
