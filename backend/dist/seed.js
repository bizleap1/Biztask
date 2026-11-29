"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
async function main() {
    const organization = await prisma.organization.upsert({
        where: { name: 'Initial Organization' },
        update: {},
        create: { name: 'Initial Organization' },
    });
    const dev = await prisma.department.upsert({
        where: { organizationId_name: { organizationId: organization.id, name: 'Development' } },
        update: {},
        create: { name: 'Development', organizationId: organization.id },
    });
    const media = await prisma.department.upsert({
        where: { organizationId_name: { organizationId: organization.id, name: 'Media' } },
        update: {},
        create: { name: 'Media', organizationId: organization.id },
    });
    console.log('Departments seeded:', dev.name, media.name);
}
main()
    .catch((e) => {
    console.error(e);
})
    .finally(async () => {
    await prisma.$disconnect();
});
