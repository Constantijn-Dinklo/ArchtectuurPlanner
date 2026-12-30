const DEVELOPMENT_ORIGIN = 'http://localhost:5173';

export function getAllowedOrigins(): string[] {
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    // A browser sends an origin without a trailing slash
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter((origin) => origin);

  if (origins.length) return origins;

  if (process.env.NODE_ENV === 'production') {
    console.error('❌ CORS_ORIGINS is missing: the backend needs the address of the frontend');
    process.exit(1);
  }
  return [DEVELOPMENT_ORIGIN];
}
