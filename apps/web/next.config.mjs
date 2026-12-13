import nextEnv from '@next/env';

const { loadEnvConfig } = nextEnv;
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
// Single local env file lives at the monorepo root; load it (and any
// app-local files, if reintroduced) before exporting the config so
// NEXT_PUBLIC_* values are available at build time.
loadEnvConfig(path.join(dir, '../..'));
loadEnvConfig(dir);

/** @type {import('next').NextConfig} */
const nextConfig = { reactStrictMode: true };
export default nextConfig;
