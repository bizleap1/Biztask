import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting Production Database Seeding...');

  const organization = await prisma.organization.upsert({
    where: { name: 'Initial Organization' },
    update: {},
    create: { name: 'Initial Organization' },
  });

  // 1. Ensure basic departments exist
  await prisma.department.upsert({
    where: { organizationId_name: { organizationId: organization.id, name: 'Management' } },
    update: {},
    create: { name: 'Management', organizationId: organization.id },
  });

  await prisma.department.upsert({
    where: { organizationId_name: { organizationId: organization.id, name: 'Development' } },
    update: {},
    create: { name: 'Development', organizationId: organization.id },
  });

  await prisma.department.upsert({
    where: { organizationId_name: { organizationId: organization.id, name: 'Media' } },
    update: {},
    create: { name: 'Media', organizationId: organization.id },
  });

  const mgmtDept = await prisma.department.findUnique({
    where: { organizationId_name: { organizationId: organization.id, name: 'Management' } }
  });

  // 2. Safely Seed SuperAdmin
  const existingSuperAdmin = await prisma.user.findFirst({
    where: { role: 'SuperAdmin' }
  });

  if (existingSuperAdmin) {
    console.log('SuperAdmin already exists. Skipping seed.');
  } else {
    const adminName = process.env.SUPER_ADMIN_NAME;
    const adminEmail = process.env.SUPER_ADMIN_EMAIL;
    const adminPassword = process.env.SUPER_ADMIN_PASSWORD;

    if (!adminName || !adminEmail || !adminPassword) {
      console.error('ERROR: Missing SUPER_ADMIN_* environment variables.');
      process.exit(1);
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(adminPassword, salt);

    await prisma.user.create({
      data: {
        name: adminName,
        email: adminEmail,
        password: hashedPassword,
        role: 'SuperAdmin',
        organizationId: organization.id,
        departmentId: mgmtDept?.id,
        isActive: true,
        mustChangePassword: false,
      },
    });
    console.log('SuperAdmin created successfully.');
  }

  console.log('Seeding Complete!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
