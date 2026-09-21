import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  const corsOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  // "*" allows any origin (handy for the demo); otherwise use the allow-list.
  const origin = corsOrigins.includes('*') ? true : corsOrigins;
  app.enableCors({ origin, credentials: true });

  const port = Number(process.env.PORT ?? 3001);
  // Bind to 0.0.0.0 so container hosts (Railway) can route to the app.
  await app.listen(port, '0.0.0.0');
}
void bootstrap();
