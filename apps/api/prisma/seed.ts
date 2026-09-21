import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

async function main() {
  // Safety: if the DB already has businesses, only wipe+reseed when SEED_RESET=1.
  // This prevents an accidental production data wipe if the seed re-runs on deploy.
  const existing = await prisma.business.count();
  if (existing > 0 && process.env.SEED_RESET !== '1') {
    console.log(
      `Database already has ${existing} business(es); skipping seed. ` +
        'Set SEED_RESET=1 to force a clean re-seed.',
    );
    return;
  }

  console.log('Seeding database...');

  // Clean slate (order matters for FKs; onDelete cascade also helps).
  await prisma.reservation.deleteMany();
  await prisma.openingHours.deleteMany();
  await prisma.resource.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.queue.deleteMany();
  await prisma.service.deleteMany();
  await prisma.staff.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.business.deleteMany();

  const password = await bcrypt.hash('password123', 10);

  // Weekday + weekend opening hours: 8:00 (480) to 20:00 (1200), all week.
  const openingHoursForAllWeek = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    openMinute: 8 * 60,
    closeMinute: 20 * 60,
  }));

  // -------------------------------------------------------------------------
  // Business 1: a clinic (queue-focused)
  // -------------------------------------------------------------------------
  const clinic = await prisma.business.create({
    data: {
      name: 'Sunrise Medical Clinic',
      description: 'Walk-in clinic with digital queuing.',
      address: '123 Rizal St, Manila',
      phone: '+63 2 8123 4567',
      staff: {
        create: [
          {
            email: 'owner@clinic.test',
            passwordHash: password,
            name: 'Dr. Elena Cruz',
            role: 'OWNER',
          },
          {
            email: 'staff@clinic.test',
            passwordHash: password,
            name: 'Nurse Ramon',
            role: 'STAFF',
          },
        ],
      },
      services: {
        create: [
          { name: 'General Consultation' },
          { name: 'Laboratory Test' },
        ],
      },
    },
    include: { services: true },
  });

  await prisma.queue.create({
    data: {
      name: 'Consultation Queue',
      businessId: clinic.id,
      serviceId: clinic.services[0]?.id ?? null,
    },
  });

  // -------------------------------------------------------------------------
  // Business 2: a pickleball venue (reservation-focused)
  // -------------------------------------------------------------------------
  const venue = await prisma.business.create({
    data: {
      name: 'Ace Pickleball Courts',
      description: 'Book a court by the hour.',
      address: '45 Bonifacio Ave, Taguig',
      phone: '+63 2 8987 6543',
      staff: {
        create: [
          {
            email: 'owner@ace.test',
            passwordHash: password,
            name: 'Marco Santos',
            role: 'OWNER',
          },
          {
            email: 'staff@ace.test',
            passwordHash: password,
            name: 'Front Desk',
            role: 'STAFF',
          },
        ],
      },
      services: {
        create: [{ name: 'Court Booking' }],
      },
    },
  });

  // A walk-in queue for the venue too (equipment rental line).
  await prisma.queue.create({
    data: { name: 'Equipment Rental', businessId: venue.id },
  });

  // Two bookable courts, each open all week 8:00-20:00, 60-min slots.
  for (const courtName of ['Court 1', 'Court 2']) {
    await prisma.resource.create({
      data: {
        name: courtName,
        slotMinutes: 60,
        businessId: venue.id,
        openingHours: { create: openingHoursForAllWeek },
      },
    });
  }

  // -------------------------------------------------------------------------
  // A couple of demo customers.
  // -------------------------------------------------------------------------
  await prisma.customer.createMany({
    data: [
      { phone: '+639170000001', name: 'Juan dela Cruz' },
      { phone: '+639170000002', name: 'Maria Clara' },
    ],
  });

  const businessCount = await prisma.business.count();
  const staffCount = await prisma.staff.count();
  const resourceCount = await prisma.resource.count();
  console.log(
    `Seed complete: ${businessCount} businesses, ${staffCount} staff, ${resourceCount} resources.`,
  );
  console.log('Business logins (password: password123):');
  console.log('  owner@clinic.test / staff@clinic.test');
  console.log('  owner@ace.test / staff@ace.test');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
