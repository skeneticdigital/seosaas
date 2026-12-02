import express from 'express';
import cors from 'cors';
import helmetPkg from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import { testDbConnection } from './db/pool.js';

const helmet = (helmetPkg as any).default ?? helmetPkg;

import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import websitesRoutes from './routes/websites.routes.js';
import seoRoutes from './routes/seo.routes.js';
import integrationsRoutes from './routes/integrations.routes.js';
import leadsRoutes from './routes/leads.routes.js';
import reportsRoutes from './routes/reports.routes.js';

const app = express();

app.use(helmet());
const allowedOrigins = [
  env.FRONTEND_URL,
  'https://frontend-5p5k.vercel.app',
  'http://localhost:5173',
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: { error: 'Too many login attempts. Please wait 15 minutes.' },
});
app.use('/api/auth/login', authLimiter);

app.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Skenetic Digital SEO Intelligence API',
    health: '/api/health',
  });
});

app.get('/api/health', async (_req, res) => {
  const dbOk = await testDbConnection();
  res.json({
    status: dbOk ? 'ok' : 'degraded',
    service: 'Skenetic Digital SEO Intelligence API',
    database: dbOk ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/websites', websitesRoutes);
app.use('/api/seo', seoRoutes);
app.use('/api/integrations', integrationsRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/reports', reportsRoutes);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server Error]', err);
  res.status(500).json({ error: 'Internal server error.' });
});

if (!process.env.VERCEL) {
  app.listen(env.PORT, () => {
    console.log(`[Skenetic SEO API] Running on http://localhost:${env.PORT}`);
  });
}

export default app;
