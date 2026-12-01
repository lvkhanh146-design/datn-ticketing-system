import { PrismaClient } from '@prisma/client';

// Singleton guard: tránh tạo nhiều PrismaClient instance khi nodemon hot-reload
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export default prisma;
