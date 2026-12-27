import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma, toJsonSafe } from '../lib/prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';

export const paymentsRouter = Router();

const servicePaySchema = z.object({
  cardId: z.string().min(1),
  serviceName: z.string().min(2).max(60),
  category: z.string().min(2).max(30),
  account: z.string().min(3).max(60),
  amountUzs: z.number().int().min(1000),
});

paymentsRouter.post('/service', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const data = servicePaySchema.parse(req.body);
    const amt = BigInt(data.amountUzs);
    const cashback = BigInt(Math.round(data.amountUzs * 0.01));

    const result = await prisma.$transaction(async (tx) => {
      const card = await tx.card.findFirst({ where: { id: data.cardId, userId: req.userId } });
      if (!card || card.isFrozen) throw Object.assign(new Error('Faol karta topilmadi'), { status: 400 });
      if (card.balanceUzs < amt) throw Object.assign(new Error('Kartada mablagʻ yetarli emas'), { status: 400 });

      await tx.card.update({ where: { id: card.id }, data: { balanceUzs: { decrement: amt } } });
      await tx.user.update({ where: { id: req.userId }, data: { cashbackUzs: { increment: cashback } } });

      return tx.transaction.create({
        data: {
          userId: req.userId!,
          type: 'EXPENSE',
          title: `${data.serviceName} (${data.account})`,
          amountUzs: amt,
          category: data.category,
          cardLabel: `${card.network} ••${card.maskedPan.slice(-4)}`,
        },
      });
    });

    res.status(201).json({ transaction: toJsonSafe(result), cashbackAddedUzs: Number(cashback) });
  } catch (err) { next(err); }
});

// HMAC-verified webhook placeholder for Click / Payme merchant callbacks
paymentsRouter.post('/webhook', (req, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET || '';
  const signature = String(req.headers['x-signature'] || '');
  if (!secret || !signature) {
    res.status(401).json({ error: 'Imzo yoki secret mavjud emas' });
    return;
  }
  const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(req.body)).digest('hex');
  if (expected.length !== signature.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
    res.status(403).json({ error: 'Notoʻgʻri webhook imzosi' });
    return;
  }
  // TODO: reconcile external Click/Payme payment ID with your Transaction table
  res.json({ ok: true });
});
