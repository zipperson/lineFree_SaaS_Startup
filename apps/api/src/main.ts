import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { initSentry } from './common/sentry.js';

async function bootstrap() {
  // Error monitoring (no-op unless SENTRY_DSN is set).
  initSentry();

  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  // Structured error logging + Sentry reporting for 5xx.
  app.useGlobalFilters(new AllExceptionsFilter());

  const corsOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowAll = corsOrigins.includes('*');
  // Any localhost/127.0.0.1 origin (any port) is always allowed so local dev
  // — including Flutter web on a random port — works without reconfiguring CORS.
  const isLocalhost = (o: string): boolean =>
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

  app.enableCors({
    origin: (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Non-browser clients (no Origin header) are always allowed.
      if (!origin) return cb(null, true);
      if (allowAll || isLocalhost(origin) || corsOrigins.includes(origin)) {
        return cb(null, true);
      }
      return cb(null, false);
    },
    credentials: true,
  });

  const port = Number(process.env.PORT ?? 3001);
  // Bind to 0.0.0.0 so container hosts (Railway) can route to the app.
  await app.listen(port, '0.0.0.0');
}
void bootstrap();
