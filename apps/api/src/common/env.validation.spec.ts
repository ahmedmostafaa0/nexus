import { validateEnv } from './env.validation';

const STRONG = '9f3ac217be04d85c1a72f96d30b54e8c7d19a02bf46e8d51293a0c7b4e6d8091';

function prodEnv(overrides: Record<string, unknown> = {}) {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pass@host/db',
    DIRECT_URL: 'postgresql://user:pass@direct/db',
    JWT_SECRET: STRONG,
    JWT_REFRESH_SECRET: 'y'.repeat(48),
    CORS_ORIGIN: 'https://app.example.com',
    WEB_URL: 'https://app.example.com',
    ...overrides,
  };
}

describe('validateEnv', () => {
  it('passes with a complete production configuration', () => {
    expect(() => validateEnv(prodEnv())).not.toThrow();
  });

  it('fails when production secrets are missing or placeholders', () => {
    expect(() => validateEnv(prodEnv({ JWT_SECRET: 'change-me-in-production-at-least-32-chars' }))).toThrow(/JWT_SECRET/);
    expect(() => validateEnv(prodEnv({ JWT_REFRESH_SECRET: '' }))).toThrow(/JWT_REFRESH_SECRET/);
    expect(() => validateEnv(prodEnv({ JWT_SECRET: 'too-short' }))).toThrow(/JWT_SECRET/);
  });

  it('fails when Neon connection variables are missing in production', () => {
    expect(() => validateEnv(prodEnv({ DATABASE_URL: '' }))).toThrow(/DATABASE_URL/);
    expect(() => validateEnv(prodEnv({ DIRECT_URL: '' }))).toThrow(/DIRECT_URL/);
  });

  it('fails when CORS/WEB origins point at localhost in production', () => {
    expect(() => validateEnv(prodEnv({ CORS_ORIGIN: 'http://localhost:3000' }))).toThrow(/CORS_ORIGIN/);
    expect(() => validateEnv(prodEnv({ WEB_URL: 'http://localhost:3000' }))).toThrow(/WEB_URL/);
  });

  it('fails when the cloudinary driver is selected without credentials', () => {
    expect(() => validateEnv(prodEnv({ STORAGE_DRIVER: 'cloudinary' }))).toThrow(/CLOUDINARY_/);
    expect(() =>
      validateEnv(
        prodEnv({
          STORAGE_DRIVER: 'cloudinary',
          CLOUDINARY_CLOUD_NAME: 'demo',
          CLOUDINARY_API_KEY: '123456789012345',
          CLOUDINARY_API_SECRET: 'test-secret',
        }),
      ),
    ).not.toThrow();
  });

  it('is permissive in development (only DATABASE_URL required)', () => {
    expect(() => validateEnv({ NODE_ENV: 'development', DATABASE_URL: 'postgresql://x/y' })).not.toThrow();
    expect(() => validateEnv({ NODE_ENV: 'development' })).toThrow(/DATABASE_URL/);
  });

  it('rejects live Stripe keys in every environment (Sandbox only)', () => {
    expect(() => validateEnv(prodEnv({ STRIPE_SECRET_KEY: 'sk_live_51H7example' }))).toThrow(/LIVE/);
    expect(() =>
      validateEnv({ NODE_ENV: 'development', DATABASE_URL: 'postgresql://x/y', STRIPE_SECRET_KEY: 'rk_live_abc' }),
    ).toThrow(/LIVE/);
    expect(() => validateEnv(prodEnv({ STRIPE_SECRET_KEY: 'sk_test_51H7example' }))).not.toThrow();
  });
});
