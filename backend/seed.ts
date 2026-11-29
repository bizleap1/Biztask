import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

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
