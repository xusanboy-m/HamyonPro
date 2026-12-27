import { Router } from 'express';
import { z } from 'zod';
import { prisma, toJsonSafe } from '../lib/prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';

export const goalsRouter = Router();
goalsRouter.use(requireAuth);

const goalSchema = z.object({
  title: z.string().min(2).max(80),
  targetUzs: z.number().int().min(1000),
  currentUzs: z.number().int().min(0).default(0),
  deadline: z.string().datetime(),
});

goalsRouter.get('/', async (req: AuthRequest, res, next) => {
  try {
    const list = await prisma.goal.findMany({ where: { userId: req.userId }, orderBy: { deadline: 'asc' } });
    res.json(toJsonSafe(list));
  } catch (err) { next(err); }
});

goalsRouter.post('/', async (req: AuthRequest, res, next) => {
  try {
    const data = goalSchema.parse(req.body);
    const created = await prisma.goal.create({
      data: {
        userId: req.userId!,
        title: data.title,
        targetUzs: BigInt(data.targetUzs),
        currentUzs: BigInt(data.currentUzs),
        deadline: new Date(data.deadline),
      },
    });
    res.status(201).json(toJsonSafe(created));
  } catch (err) { next(err); }
});

goalsRouter.post('/:id/contribute', async (req: AuthRequest, res, next) => {
  try {
    const { amountUzs } = z.object({ amountUzs: z.number().int().min(1000) }).parse(req.body);
    const existing = await prisma.goal.findFirst({ where: { id: String(req.params.id), userId: req.userId } });
    if (!existing) { res.status(404).json({ error: 'Maqsad topilmadi' }); return; }
    const updated = await prisma.goal.update({
      where: { id: existing.id },
      data: { currentUzs: { increment: BigInt(amountUzs) } },
    });
    res.json(toJsonSafe(updated));
  } catch (err) { next(err); }
});
