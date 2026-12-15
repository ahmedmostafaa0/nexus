import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  // rawBody retained so Stripe webhook signatures verify against the exact request bytes.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  const isProduction = config.get<string>('NODE_ENV') === 'production';
  // API docs are disabled in production by default (set ENABLE_SWAGGER=true to opt in).
  const swaggerEnabled = !isProduction || config.get<string>('ENABLE_SWAGGER') === 'true';

  // This is a JSON API: default-src 'none' is correct when no docs UI is served.
  // When Swagger UI is enabled (dev, or explicit opt-in) it needs self/inline allowances.
  app.use(helmet({
    contentSecurityPolicy: {
      directives: swaggerEnabled
        ? {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:'],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            baseUri: ["'none'"],
            formAction: ["'none'"],
          }
        : {
            defaultSrc: ["'none'"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            baseUri: ["'none'"],
            formAction: ["'none'"],
          },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }));
  const corsOrigin = config.get<string>('CORS_ORIGIN') ?? 'http://localhost:3000';
  app.enableCors({
    origin: corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Nexus API')
      .setDescription('Nexus project management SaaS API — auth, workspaces, RBAC, projects, tasks, realtime, billing.')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  // Graceful shutdown: run OnModuleDestroy hooks (Prisma disconnect, socket close) on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  const port = Number(config.get<string>('PORT') ?? 4000);
  await app.listen(port);
  logger.log(`Nexus API listening on port ${port} (docs: ${swaggerEnabled ? 'enabled at /api/docs' : 'disabled'})`);
}
bootstrap().catch((err) => {
  new Logger('Bootstrap').error('Failed to start API', err instanceof Error ? err.stack : String(err));
  process.exit(1);
});
