import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

// Helper to serialize BigInt values safely in JSON responses
export function toJsonSafe<T>(data: T): T {
  return JSON.parse(
    JSON.stringify(data, (_key, value) => (typeof value === 'bigint' ? Number(value) : value))
  );
}
