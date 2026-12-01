"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const globalForPrisma = global;
const prisma = globalForPrisma.prisma || new client_1.PrismaClient();
globalForPrisma.prisma = prisma;
exports.default = prisma;
