import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { CardNetwork } from '@prisma/client';
import { prisma, toJsonSafe } from '../lib/prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';

export const cardsRouter = Router();
cardsRouter.use(requireAuth);

const addCardSchema = z.object({
  name: z.string().min(1).max(60),
  number: z.string().transform((v) => v.replace(/\D/g, '')).refine((v) => v.length === 16, 'Karta raqami 16 ta raqam boʻlishi kerak'),
  expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'OO/YY formatida kiriting'),
  initialBalanceUzs: z.number().int().min(0).default(0),
});

function detectNetwork(pan16: string): CardNetwork {
  if (pan16.startsWith('9860')) return 'HUMO';
  if (pan16.startsWith('4')) return 'VISA';
  return 'UZCARD';
}

cardsRouter.get('/', async (req: AuthRequest, res, next) => {
  try {
    const cards = await prisma.card.findMany({ where: { userId: req.userId }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] });
    res.json(toJsonSafe(cards));
  } catch (err) { next(err); }
});

cardsRouter.post('/', async (req: AuthRequest, res, next) => {
  try {
    const data = addCardSchema.parse(req.body);
    const network = detectNetwork(data.number);
    const maskedPan = `${data.number.slice(0, 4)} •••• •••• ${data.number.slice(-4)}`;
    // Tokenize reference (replace with real Uzcard/Humo/PSP token in production)
    const tokenRef = `tok_${crypto.randomBytes(12).toString('hex')}`;
    const count = await prisma.card.count({ where: { userId: req.userId } });

    const card = await prisma.card.create({
      data: {
        userId: req.userId!,
        name: data.name,
        network,
        maskedPan,
        tokenRef,
        expiry: data.expiry,
        balanceUzs: BigInt(data.initialBalanceUzs),
        isPrimary: count === 0,
      },
    });
    await prisma.auditLog.create({ data: { userId: req.userId, action: 'CARD_ADDED', meta: { cardId: card.id, network } } });
    res.status(201).json(toJsonSafe(card));
  } catch (err) { next(err); }
});

cardsRouter.patch('/:id/freeze', async (req: AuthRequest, res, next) => {
  try {
    const existing = await prisma.card.findFirst({ where: { id: String(req.params.id), userId: req.userId } });
    if (!existing) { res.status(404).json({ error: 'Karta topilmadi' }); return; }
    const updated = await prisma.card.update({ where: { id: existing.id }, data: { isFrozen: !existing.isFrozen } });
    res.json(toJsonSafe(updated));
  } catch (err) { next(err); }
});

cardsRouter.patch('/:id/primary', async (req: AuthRequest, res, next) => {
  try {
    const existing = await prisma.card.findFirst({ where: { id: String(req.params.id), userId: req.userId } });
    if (!existing) { res.status(404).json({ error: 'Karta topilmadi' }); return; }
    const updated = await prisma.$transaction(async (tx) => {
      await tx.card.updateMany({ where: { userId: req.userId }, data: { isPrimary: false } });
      return tx.card.update({ where: { id: existing.id }, data: { isPrimary: true } });
    });
    res.json(toJsonSafe(updated));
  } catch (err) { next(err); }
});
