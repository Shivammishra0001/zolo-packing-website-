import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import { config } from './config.js';

async function bootstrap() {
  const env = config(); // fail fast on a bad environment
  // rawBody keeps the exact bytes payment providers sign.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  app.set('trust proxy', 1);
  configureApp(app);
  await app.listen(env.PORT);
}
await bootstrap();
