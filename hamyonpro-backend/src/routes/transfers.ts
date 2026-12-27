import { Router } from 'express';
import { z } from 'zod';
import { prisma, toJsonSafe } from '../lib/prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';

export const transfersRouter = Router();
transfersRouter.use(requireAuth);

const externalSchema = z.object({
  fromCardId: z.string().min(1),
  recipient: z.string().min(6).max(32),
  amountUzs: z.number().int().min(1000),
  note: z.string().max(120).optional(),
});

const ownSchema = z.object({
  fromCardId: z.string().min(1),
  toCardId: z.string().min(1),
  amountUzs: z.number().int().min(1000),
});

// External P2P Transfer (0.5% fee, 0.2% cashback) — atomic DB transaction
transfersRouter.post('/external', async (req: AuthRequest, res, next) => {
  try {
    const data = externalSchema.parse(req.body);
    const fee = BigInt(Math.round(data.amountUzs * 0.005));
    const cashback = BigInt(Math.round(data.amountUzs * 0.002));
    const total = BigInt(data.amountUzs) + fee;

    const result = await prisma.$transaction(async (tx) => {
      const card = await tx.card.findFirst({ where: { id: data.fromCardId, userId: req.userId } });
      if (!card || card.isFrozen) throw Object.assign(new Error('Faol karta topilmadi'), { status: 400 });
      if (card.balanceUzs < total) throw Object.assign(new Error('Kartada mablagʻ yetarli emas'), { status: 400 });

      await tx.card.update({ where: { id: card.id }, data: { balanceUzs: { decrement: total } } });
      await tx.user.update({ where: { id: req.userId }, data: { cashbackUzs: { increment: cashback } } });

      const txn = await tx.transaction.create({
        data: {
          userId: req.userId!,
          type: 'EXPENSE',
          title: `P2P: ${data.recipient}${data.note ? ` — ${data.note}` : ''}`,
          amountUzs: total,
          feeUzs: fee,
          category: 'otkazma',
          cardLabel: `${card.network} ••${card.maskedPan.slice(-4)}`,
        },
      });
      await tx.auditLog.create({ data: { userId: req.userId, action: 'P2P_EXTERNAL', meta: { txnId: txn.id, amount: data.amountUzs }, ip: req.ip } });
      return txn;
    });

    res.status(201).json(toJsonSafe(result));
  } catch (err) { next(err); }
});

// Own-card transfer (0% fee) — stored as TRANSFER so monthly expense stats stay accurate
transfersRouter.post('/own', async (req: AuthRequest, res, next) => {
  try {
    const data = ownSchema.parse(req.body);
    if (data.fromCardId === data.toCardId) {
      res.status(400).json({ error: 'Boshqa-boshqa kartalarni tanlang' });
      return;
    }
    const amt = BigInt(data.amountUzs);

    const result = await prisma.$transaction(async (tx) => {
      const fromCard = await tx.card.findFirst({ where: { id: data.fromCardId, userId: req.userId } });
      const toCard = await tx.card.findFirst({ where: { id: data.toCardId, userId: req.userId } });
      if (!fromCard || !toCard || fromCard.isFrozen || toCard.isFrozen) {
        throw Object.assign(new Error('Faol kartalar topilmadi'), { status: 400 });
      }
      if (fromCard.balanceUzs < amt) throw Object.assign(new Error('Kartada mablagʻ yetarli emas'), { status: 400 });

      await tx.card.update({ where: { id: fromCard.id }, data: { balanceUzs: { decrement: amt } } });
      await tx.card.update({ where: { id: toCard.id }, data: { balanceUzs: { increment: amt } } });

      return tx.transaction.create({
        data: {
          userId: req.userId!,
          type: 'TRANSFER',
          title: `Ichki oʻtkazma: ${fromCard.network} → ${toCard.network}`,
          amountUzs: amt,
          feeUzs: 0n,
          category: 'otkazma',
          cardLabel: `${fromCard.network} ••${fromCard.maskedPan.slice(-4)} → ••${toCard.maskedPan.slice(-4)}`,
        },
      });
    });

    res.status(201).json(toJsonSafe(result));
  } catch (err) { next(err); }
});
