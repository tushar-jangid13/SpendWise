import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import expensesRoutes from './routes/expenses.js';
import incomesRoutes from './routes/incomes.js';
import categoriesRoutes from './routes/categories.js';
import budgetsRoutes from './routes/budgets.js';
import vendorsRoutes from './routes/vendors.js';
import recurringRoutes from './routes/recurring.js';
import ocrRoutes from './routes/ocr.js';
import exportRoutes from './routes/export.js';
import { authenticate } from './auth-middleware.js';
import { initDatabase, postgresDB } from './database.js';

dotenv.config();

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 5001;
const defaultOrigins = process.env.NODE_ENV === 'production'
  ? [
      'https://spendwise.tusharjangid420420.workers.dev',
      'https://spendwise.com',
      'https://www.spendwise.com'
    ]
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];
const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',').map(origin => origin.trim()).filter(Boolean);
const allowedOrigins = [...new Set([...defaultOrigins, ...configuredOrigins])];
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.use(cors({ credentials: true, origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)) }));
app.use((req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin');
    if (origin && !allowedOrigins.includes(origin)) return res.status(403).json({ success: false, message: 'Request origin is not allowed.' });
  }
  next();
});
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

const authAttempts = new Map();
function limitAuthAttempts(req, res, next) {
  const now = Date.now();
  const key = `${req.ip}:${req.originalUrl.split('?')[0]}`;
  let attempt = authAttempts.get(key);
  if (!attempt || attempt.resetAt <= now) {
    attempt = { count: 0, resetAt: now + 15 * 60 * 1000 };
    authAttempts.set(key, attempt);
  }
  attempt.count += 1;
  if (authAttempts.size > 10_000) {
    for (const [attemptKey, value] of authAttempts) if (value.resetAt <= now) authAttempts.delete(attemptKey);
  }
  if (attempt.count > 12) {
    res.setHeader('Retry-After', String(Math.ceil((attempt.resetAt - now) / 1000)));
    return res.status(429).json({ success: false, message: 'Too many sign-in attempts. Try again later.' });
  }
  next();
}
app.use('/api/auth/login', limitAuthAttempts);
app.use('/api/auth/register', limitAuthAttempts);

const apiAttempts = new Map();
app.use('/api', (req, res, next) => {
  const now = Date.now();
  const key = req.ip;
  let item = apiAttempts.get(key);
  if (!item || item.resetAt <= now) { item = { count: 0, resetAt: now + 60_000 }; apiAttempts.set(key, item); }
  item.count += 1;
  if (apiAttempts.size > 10_000) for (const [ip, value] of apiAttempts) if (value.resetAt <= now) apiAttempts.delete(ip);
  if (item.count > 300) { res.setHeader('Retry-After', String(Math.ceil((item.resetAt - now) / 1000))); return res.status(429).json({ success: false, message: 'Too many requests. Try again shortly.' }); }
  next();
});

// Public endpoints are limited to health checks and account registration/sign-in.
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    appName: 'Spendwise API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/expenses', authenticate, expensesRoutes);
app.use('/api/incomes', authenticate, incomesRoutes);
app.use('/api/categories', authenticate, categoriesRoutes);
app.use('/api/budgets', authenticate, budgetsRoutes);
app.use('/api/vendors', authenticate, vendorsRoutes);
app.use('/api/recurring', authenticate, recurringRoutes);
app.use('/api/ocr', authenticate, ocrRoutes);
app.use('/api/export', authenticate, exportRoutes);

app.use('/api', (req, res) => res.status(404).json({ success: false, message: 'API route not found.' }));

app.use((err, req, res, next) => {
  console.error('API request failed:', { method: req.method, path: req.path, status: err.status || 500 });
  if (res.headersSent) return next(err);
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).json({ success: false, message: status === 413 ? 'Request is too large.' : 'A server error occurred.' });
});

await initDatabase();
const server = app.listen(PORT, () => {
  console.log(`🚀 Spendwise backend connected to PostgreSQL at http://localhost:${PORT}`);
});

process.on('SIGTERM', () => server.close(async () => {
  await postgresDB.close();
  process.exit(0);
}));
