import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startAlertsWorker } from './alerts/worker.js';
import { adminRouter } from './routes/admin.js';
import { alertsRouter } from './routes/alerts.js';
import { authRouter } from './routes/auth.js';
import { examsRouter } from './routes/exams.js';
import { filesRouter } from './routes/files.js';
import { peopleRouter } from './routes/people.js';
import { scheduleRouter } from './routes/schedule.js';
import { submissionsRouter } from './routes/submissions.js';
import { subjectsRouter } from './routes/subjects.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3847);
const HOST = process.env.HOST ?? '0.0.0.0';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// API routes
app.use('/api/auth', authRouter);
app.use('/api/schedule', scheduleRouter);
app.use('/api/exams', examsRouter);
app.use('/api/subjects', subjectsRouter);
app.use('/api/files', filesRouter);
app.use('/api/submissions', submissionsRouter);
app.use('/api/people', peopleRouter);
app.use('/api/admin', adminRouter);
app.use('/api/alerts', alertsRouter);

// Serve built PWA frontend in production mode
const distDir = path.resolve(__dirname, '../../dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/assets/')) {
      next();
      return;
    }
    res.sendFile('index.html', { root: distDir });
  });
}

function getLanIp(): string | null {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return null;
}

startAlertsWorker();

app.listen(PORT, HOST, () => {
  const lan = getLanIp();
  console.log(`\n🎓 Přehledný IS proxy běží na http://localhost:${PORT}`);
  if (lan) {
    console.log(`📱 V lokální síti (pro mobil/PWA): http://${lan}:${PORT}`);
  }
});
