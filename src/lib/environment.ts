import 'dotenv/config';

// A hosted API must never fall back to a temporary database or demo credentials.
export const production = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1' ||
  Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_ID);
