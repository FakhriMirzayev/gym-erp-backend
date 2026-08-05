import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { API_PREFIX, API_VERSION, CSRF_HEADER, REQUEST_ID_HEADER } from '@gym-erp/shared';

import { AppModule } from './app.module';
import { AppConfigService } from './core/config/app-config.service';
import { AppLogger } from './core/logger/app-logger.service';

// BigInt is used for AuditLog ids. JSON.stringify cannot serialise it, so it is
// rendered as a string rather than crashing the response.
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  const config = app.get(AppConfigService);
  const logger = app.get(AppLogger);
  logger.setLevel(config.logLevel);
  app.useLogger(logger);

  // cPanel/LiteSpeed sits in front of the Node process; without this the client
  // IP recorded in sessions and audit entries would be the proxy's.
  app.set('trust proxy', 1);

  app.setGlobalPrefix(`${API_PREFIX}/${API_VERSION}`);

  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(cookieParser());

  // Plan A deploys the frontend same-origin, so CORS is off. It is enabled in
  // development only, where Next.js runs on its own port.
  if (!config.isProduction) {
    app.enableCors({
      origin: config.appUrl,
      credentials: true,
      allowedHeaders: ['content-type', CSRF_HEADER],
      exposedHeaders: [REQUEST_ID_HEADER],
    });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      // Unknown fields are rejected rather than stripped: this blocks mass
      // assignment and surfaces frontend/backend contract drift immediately
      // instead of silently ignoring it.
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      validateCustomDecorators: true,
    }),
  );

  app.enableShutdownHooks();

  await app.listen(config.port, '0.0.0.0');
  logger.log(
    `API listening on port ${config.port} (${config.nodeEnv}) at /${API_PREFIX}/${API_VERSION}`,
    'Bootstrap',
  );
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'error',
      ctx: 'Bootstrap',
      msg: `Failed to start: ${message}`,
    }) + '\n',
  );
  process.exit(1);
});
