import { type INestApplication, StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import securityHeaders from './common/security-headers.js';
import { requestId } from './common/request-id.middleware.js';
import { config } from './config.js';

/** Shared by main.ts and the e2e tests, so tests run the app exactly as production does. */
export function configureApp(app: INestApplication) {
  app.use(requestId);
  app.use(securityHeaders);
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableCors({
    origin: config().CORS_ORIGINS,
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  });
  app.enableShutdownHooks();
  return app;
}
