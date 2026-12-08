// Creates the first admin account, the only staff account not created inside the admin portal.
//
//   ADMIN_EMAIL=owner@example.com ADMIN_NAME="Owner" ADMIN_PASSWORD='a long passphrase' npm run admin:create
//
// Safe to run on every deploy: an existing admin's password is never overwritten unless
// ADMIN_PASSWORD_RESET=1 is set, so a password changed later survives. It refuses to turn an existing
// customer account into staff: staff and shopping accounts are kept separate.
import 'dotenv/config';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.ADMIN_NAME?.trim() || 'Admin';
const password = process.env.ADMIN_PASSWORD ?? '';
const reset = process.env.ADMIN_PASSWORD_RESET === '1';

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Set ADMIN_EMAIL to a valid email address.');
  process.exit(1);
}
if (password.length < 12) {
  console.error('Set ADMIN_PASSWORD to at least 12 characters.');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const hasher = new PasswordHasher();

try {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) {
    await prisma.user.create({ data: { email, name, role: 'ADMIN', passwordHash: await hasher.hash(password) } });
    console.log(`Created admin ${email}.`);
  } else if (existing.role === 'CUSTOMER') {
    console.error(`${email} is a customer account. Use a different email for the admin.`);
    process.exitCode = 1;
  } else if (reset) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: 'ADMIN', isActive: true, passwordHash: await hasher.hash(password) },
    });
    await prisma.refreshToken.deleteMany({ where: { userId: existing.id } });
    console.log(`Reset the password for ${email} and signed out its sessions.`);
  } else {
    console.log(`${email} already exists; password left unchanged (set ADMIN_PASSWORD_RESET=1 to reset it).`);
  }
} finally {
  await prisma.$disconnect();
}
