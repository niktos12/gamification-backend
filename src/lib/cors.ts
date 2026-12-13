import cors from 'cors';

export function frontendCors(setting: string | undefined, production: boolean) {
  const local = 'http://localhost:3000,http://127.0.0.1:3000';
  // Both production frontends work on a fresh deployment. An explicit
  // CORS_ORIGIN replaces the public defaults. Local clients are for dev only.
  const defaults = 'https://gamification-mu.vercel.app,https://gamification-production-272594d1.up.railway.app';
  const values = (setting?.trim() || (production ? defaults : '')).split(',');
  if (!production) values.push(...local.split(','));
  const origins = values.map(value => value.trim()).filter(Boolean).map(value => {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) {
      throw new Error('CORS_ORIGIN must contain frontend origins separated by commas');
    }
    return url.origin;
  });
  return cors({
    origin: origins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    maxAge: 600,
  });
}
