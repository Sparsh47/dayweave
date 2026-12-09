import { PrismaClient } from "@prisma/client";

const cache = globalThis as typeof globalThis & { dayweaveDb?: PrismaClient };
export const db = cache.dayweaveDb ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") cache.dayweaveDb = db;
