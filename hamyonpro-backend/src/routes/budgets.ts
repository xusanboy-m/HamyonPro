import { Router } from 'express';
import { z } from 'zod';
import { prisma, toJsonSafe } from '../lib/prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';

export const budgetsRouter = Router();
budgetsRouter.use(requireAuth);

budgetsRouter.get('/', async (req: AuthRequest, res, next) => {
  try {
    const list = await prisma.budget.findMany({ where: { userId: req.userId } });
    res.json(toJsonSafe(list));
  } catch (err) { next(err); }
});

budgetsRouter.put('/:category', async (req: AuthRequest, res, next) => {
  try {
    const { limitUzs } = z.object({ limitUzs: z.number().int().min(10000) }).parse(req.body);
    const budget = await prisma.budget.upsert({
      where: { userId_category: { userId: req.userId!, category: String(req.params.category) } },
      update: { limitUzs: BigInt(limitUzs) },
      create: { userId: req.userId!, category: String(req.params.category), limitUzs: BigInt(limitUzs) },
    });
    res.json(toJsonSafe(budget));
  } catch (err) { next(err); }
});
