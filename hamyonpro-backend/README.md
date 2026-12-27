# HamyonPro Backend (Node.js + Express + TypeScript + Prisma)

**HamyonPro** ilovasi uchun xavfsiz, tranzaksion REST API backend kodi.

## Ishga tushirish

```bash
npm install
cp .env.example .env
# .env ichida DATABASE_URL va JWT_SECRET ni oʻzgartiring
npx prisma generate
npx prisma migrate dev --name init
npm run dev
```

## Asosiy endpointlar

- `POST /api/auth/register` — roʻyxatdan oʻtish (bcrypt + JWT)
- `POST /api/auth/login` — kirish
- `GET /api/auth/me` — profil maʼlumotlari
- `POST /api/auth/verify-pin` — PIN-kodni tekshirish
- `GET /api/cards` · `POST /api/cards` · `PATCH /api/cards/:id/freeze` · `PATCH /api/cards/:id/primary`
- `POST /api/transfers/external` — P2P oʻtkazma (0.5% komissiya, 0.2% keshbek, atomik `$transaction`)
- `POST /api/transfers/own` — oʻz kartalari orasida **0%** ichki oʻtkazma (`TRANSFER` turi)
- `POST /api/payments/service` — xizmat toʻlovi (1% keshbek)
- `POST /api/payments/webhook` — Click/Payme callback uchun HMAC imzo tekshiruvi
- `GET /api/transactions` · `GET /api/transactions/summary` · `POST /api/transactions` · `DELETE /api/transactions/:id`
- `GET /api/budgets` · `PUT /api/budgets/:category`
- `GET /api/goals` · `POST /api/goals` · `POST /api/goals/:id/contribute`

## Xavfsizlik eslatmalari (Production uchun)

- Kartaning toʻliq 16 xonali raqami (PAN) bazada saqlanmaydi — faqat `maskedPan` va `tokenRef`.
- Barcha summalar `BigInt` (soʻm butun birlikda) saqlanadi — suzuvchi nuqta xatolarisiz.
- Haqiqiy bank integratsiyasi uchun `tokenRef` va `/api/payments/webhook` qismini Click/Payme/Uzcard/Humo Merchant API bilan bogʻlash hamda PCI DSS talablaridan oʻtish kerak.
