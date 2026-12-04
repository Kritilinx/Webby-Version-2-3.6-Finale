import { startServer } from '../server.ts';

process.env.VO_DESKTOP_MODE = process.env.VO_DESKTOP_MODE || '1';
process.env.VO_LOCAL_ONLY = process.env.VO_LOCAL_ONLY || '1';
process.env.VO_DISABLE_STATIC = process.env.VO_DISABLE_STATIC || '1';
process.env.VO_DISABLE_VITE = process.env.VO_DISABLE_VITE || '1';
process.env.NODE_ENV = 'production';

void startServer().catch((err) => {
  console.error('[Sidecar Fatal]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
