import { Router } from 'express';
import { z } from 'zod';
import { TransactionType } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';

export const transactionsRouter = Router();
transactionsRouter.use(requireAuth);

const createSchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE', 'TRANSFER']),
  title: z.string().min(1).max(120),
  amountUzs: z.number().int().min(1),
  category: z.string().min(1).max(30),
  occurredAt: z.string().datetime().optional(),
});

transactionsRouter.get('/', async (req: AuthRequest, res, next) => {
  try {
    const type = req.query.type as TransactionType | undefined;
    const category = req.query.category as string | undefined;
    const q = (req.query.q as string | undefined)?.trim();

    const list = await prisma.transaction.findMany({
      where: {
        userId: req.userId,
        ...(type ? { type } : {}),
        ...(category ? { category } : {}),
        ...(q ? { title: { contains: q, mode: 'insensitive' } } : {}),
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
    res.json(toJsonSafe(list));
  } catch (err) { next(err); }
});

transactionsRouter.get('/summary', async (req: AuthRequest, res, next) => {
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const [cards, txns, user] = await Promise.all([
      prisma.card.findMany({ where: { userId: req.userId } }),
      prisma.transaction.findMany({ where: { userId: req.userId, occurredAt: { gte: monthStart } } }),
      prisma.user.findUnique({ where: { id: req.userId }, select: { cashbackUzs: true } }),
    ]);

    const totalBalance = cards.reduce((s, c) => s + c.balanceUzs, 0n);
    // Internal TRANSFER entries are excluded from monthly income/expense KPIs
    const monthlyIncome = txns.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amountUzs, 0n);
    const monthlyExpense = txns.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amountUzs, 0n);
    const savingsRate = monthlyIncome > 0n ? Math.max(0, Number(((monthlyIncome - monthlyExpense) * 100n) / monthlyIncome)) : 0;

    res.json(toJsonSafe({ totalBalance, monthlyIncome, monthlyExpense, savingsRate, cashbackUzs: user?.cashbackUzs ?? 0n }));
  } catch (err) { next(err); }
});

transactionsRouter.post('/', async (req: AuthRequest, res, next) => {
  try {
    const data = createSchema.parse(req.body);
    const created = await prisma.transaction.create({
      data: {
        userId: req.userId!,
        type: data.type,
        title: data.title,
        amountUzs: BigInt(data.amountUzs),
        category: data.category,
        occurredAt: data.occurredAt ? new Date(data.occurredAt) : new Date(),
      },
    });
    res.status(201).json(toJsonSafe(created));
  } catch (err) { next(err); }
});

transactionsRouter.delete('/:id', async (req: AuthRequest, res, next) => {
  try {
    const existing = await prisma.transaction.findFirst({ where: { id: String(req.params.id), userId: req.userId } });
    if (!existing) { res.status(404).json({ error: 'Tranzaksiya topilmadi' }); return; }
    await prisma.transaction.delete({ where: { id: existing.id } });
    res.status(204).send();
  } catch (err) { next(err); }
});
