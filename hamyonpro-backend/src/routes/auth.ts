import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma, toJsonSafe } from '../lib/prisma';
import { AuthRequest, requireAuth } from '../middleware/auth';

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().min(2).max(80),
  phone: z.string().regex(/^\+998\d{9}$/, 'Telefon +998XXXXXXXXX formatida boʻlishi kerak'),
  password: z.string().min(6).max(64),
  pin: z.string().regex(/^\d{4}$/).optional(),
});

const loginSchema = z.object({
  phone: z.string().regex(/^\+998\d{9}$/),
  password: z.string().min(1),
});

function signToken(userId: string): string {
  const secret = process.env.JWT_SECRET || 'dev-secret-change-me';
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign({ sub: userId }, secret, { expiresIn } as jwt.SignOptions);
}

authRouter.post('/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const exists = await prisma.user.findUnique({ where: { phone: data.phone } });
    if (exists) {
      res.status(409).json({ error: 'Bu telefon raqam allaqachon roʻyxatdan oʻtgan' });
      return;
    }
    const passwordHash = await bcrypt.hash(data.password, 12);
    const pinHash = data.pin ? await bcrypt.hash(data.pin, 10) : null;
    const user = await prisma.user.create({
      data: { fullName: data.fullName, phone: data.phone, passwordHash, pinHash },
      select: { id: true, fullName: true, phone: true, cashbackUzs: true, biometricEnabled: true },
    });
    await prisma.auditLog.create({ data: { userId: user.id, action: 'USER_REGISTER', ip: req.ip } });
    res.status(201).json({ token: signToken(user.id), user: toJsonSafe(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { phone: data.phone } });
    if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) {
      res.status(401).json({ error: 'Telefon yoki parol notoʻgʻri' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: user.id, action: 'USER_LOGIN', ip: req.ip } });
    res.json({
      token: signToken(user.id),
      user: toJsonSafe({
        id: user.id,
        fullName: user.fullName,
        phone: user.phone,
        cashbackUzs: user.cashbackUzs,
        biometricEnabled: user.biometricEnabled,
      }),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, fullName: true, phone: true, cashbackUzs: true, biometricEnabled: true },
    });
    if (!user) { res.status(404).json({ error: 'Foydalanuvchi topilmadi' }); return; }
    res.json(toJsonSafe(user));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/verify-pin', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const { pin } = z.object({ pin: z.string().regex(/^\d{4}$/) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user || !user.pinHash) {
      res.status(400).json({ error: 'PIN-kod oʻrnatilmagan' });
      return;
    }
    const ok = await bcrypt.compare(pin, user.pinHash);
    if (!ok) { res.status(403).json({ error: 'PIN-kod notoʻgʻri' }); return; }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
