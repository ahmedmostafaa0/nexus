/**
 * Startup environment validation.
 *
 * In production (NODE_ENV=production) the API refuses to boot with missing,
 * placeholder, or localhost-bound configuration — misconfiguration must fail
 * loudly at deploy time, not silently degrade security (e.g. a weak JWT
 * secret) or leak traffic to the wrong origin.
 *
 * In development/test we only require DATABASE_URL (Prisma needs it anyway),
 * so local workflows stay zero-friction.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];
  const get = (key: string): string => {
    const v = config[key];
    return typeof v === 'string' ? v.trim() : '';
  };

  const PLACEHOLDER_MARKERS = ['change-me', 'change_me', 'dev-secret', 'your-', 'placeholder', 'example', 'replace-with', 'replace_with', 'xxxx'];

  const checkSecret = (key: string) => {
    const v = get(key);
    if (!v) {
      errors.push(`${key} is required. Generate one with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`);
      return;
    }
    if (PLACEHOLDER_MARKERS.some((m) => v.toLowerCase().includes(m))) {
      errors.push(`${key} still contains a placeholder value — set a real secret (see .env.example).`);
    } else if (v.length < 32) {
      errors.push(`${key} must be at least 32 characters.`);
    }
  };

  const isProd = get('NODE_ENV') === 'production';

  if (!get('DATABASE_URL')) {
    errors.push('DATABASE_URL is required (Neon pooled connection string).');
  }

  // Sandbox-only safeguard: this project must never hold live Stripe keys,
  // in any environment. Test keys (sk_test_...) only.
  const stripeKey = get('STRIPE_SECRET_KEY');
  if (stripeKey && /^(sk|rk)_live_/.test(stripeKey)) {
    errors.push('STRIPE_SECRET_KEY looks like a LIVE Stripe key. This project uses Stripe Sandbox/test keys only (sk_test_...) — live keys must never be configured here.');
  }

  if (isProd) {
    if (!get('DIRECT_URL')) {
      errors.push('DIRECT_URL is required (Neon direct connection string, used for migrations).');
    }
    checkSecret('JWT_SECRET');
    checkSecret('JWT_REFRESH_SECRET');

    const corsOrigin = get('CORS_ORIGIN');
    if (!corsOrigin) {
      errors.push('CORS_ORIGIN is required in production (comma-separated deployed web origins).');
    } else if (/localhost|127\.0\.0\.1/.test(corsOrigin)) {
      errors.push('CORS_ORIGIN must not contain localhost/127.0.0.1 in production.');
    }

    const webUrl = get('WEB_URL');
    if (!webUrl) {
      errors.push('WEB_URL is required in production (public web origin used in email links).');
    } else if (/localhost|127\.0\.0\.1/.test(webUrl)) {
      errors.push('WEB_URL must not be localhost in production.');
    }

    if ((get('STORAGE_DRIVER') || 'local') === 'cloudinary') {
      for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
        if (!get(key)) {
          errors.push(`${key} is required when STORAGE_DRIVER=cloudinary.`);
        }
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n- ${errors.join('\n- ')}`);
  }
  return config;
}
