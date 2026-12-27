import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { authRouter } from './routes/auth';
import { cardsRouter } from './routes/cards';
import { transfersRouter } from './routes/transfers';
import { paymentsRouter } from './routes/payments';
import { transactionsRouter } from './routes/transactions';
import { budgetsRouter } from './routes/budgets';
import { goalsRouter } from './routes/goals';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '1mb' }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false }));

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'hamyonpro-backend' }));

app.use('/api/auth', authRouter);
app.use('/api/cards', cardsRouter);
app.use('/api/transfers', transfersRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/transactions', transactionsRouter);
app.use('/api/budgets', budgetsRouter);
app.use('/api/goals', goalsRouter);

// Centralized error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Maʼlumotlar notoʻgʻri', details: err.flatten() });
    return;
  }
  const e = err as { status?: number; message?: string };
  if (e?.status && e.status >= 400 && e.status < 500) {
    res.status(e.status).json({ error: e.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Serverda ichki xatolik yuz berdi' });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => console.log(`HamyonPro API ishga tushdi: http://localhost:${port}`));
