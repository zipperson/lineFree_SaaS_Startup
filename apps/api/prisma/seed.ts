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
  await prisma.businessHours.deleteMany();
  await prisma.staff.deleteMany();
  await prisma.branch.deleteMany();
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
      address: 'Fuente Osmeña Circle, Cebu City, Cebu',
      phone: '+63 32 255 1234',
      category: 'Clinics',
      rating: 4.7,
      imageUrl:
        'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?w=800&q=60',
    },
  });
  const clinicBranch = await prisma.branch.create({
    data: {
      name: 'Main Branch',
      address: clinic.address,
      phone: clinic.phone,
      isPrimary: true,
      businessId: clinic.id,
    },
  });
  await prisma.staff.createMany({
    data: [
      {
        email: 'owner@clinic.test',
        passwordHash: password,
        name: 'DEMO CLINIC OWNER',
        role: 'OWNER',
        businessId: clinic.id,
      },
      {
        email: 'staff@clinic.test',
        passwordHash: password,
        name: 'DEMO CLINIC STAFF',
        role: 'STAFF',
        businessId: clinic.id,
        branchId: clinicBranch.id,
      },
    ],
  });
  const clinicServices = await Promise.all(
    ['General Consultation', 'Laboratory Test'].map((name) =>
      prisma.service.create({
        data: { name, businessId: clinic.id, branchId: clinicBranch.id },
      }),
    ),
  );

  await prisma.queue.create({
    data: {
      name: 'Consultation Queue',
      businessId: clinic.id,
      branchId: clinicBranch.id,
      serviceId: clinicServices[0]?.id ?? null,
    },
  });

  // -------------------------------------------------------------------------
  // Business 2: a pickleball venue (reservation-focused)
  // -------------------------------------------------------------------------
  const venue = await prisma.business.create({
    data: {
      name: 'Ace Pickleball Courts',
      description: 'Book a court by the hour.',
      address: 'Cebu IT Park, Lahug, Cebu City, Cebu',
      phone: '+63 32 231 7788',
      category: 'Sports',
      rating: 4.6,
      imageUrl:
        'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?w=800&q=60',
    },
  });
  const venueBranch = await prisma.branch.create({
    data: {
      name: 'Main Branch',
      address: venue.address,
      phone: venue.phone,
      isPrimary: true,
      businessId: venue.id,
    },
  });
  await prisma.staff.createMany({
    data: [
      {
        email: 'owner@ace.test',
        passwordHash: password,
        name: 'DEMO SPORT OWNER',
        role: 'OWNER',
        businessId: venue.id,
      },
      {
        email: 'staff@ace.test',
        passwordHash: password,
        name: 'DEMO SPORT STAFF',
        role: 'STAFF',
        businessId: venue.id,
        branchId: venueBranch.id,
      },
    ],
  });
  await prisma.service.create({
    data: { name: 'Court Booking', businessId: venue.id, branchId: venueBranch.id },
  });

  // A walk-in queue for the venue too (equipment rental line).
  await prisma.queue.create({
    data: {
      name: 'Equipment Rental',
      businessId: venue.id,
      branchId: venueBranch.id,
    },
  });

  // Two bookable courts, each open all week 8:00-20:00, 60-min slots.
  for (const courtName of ['Court 1', 'Court 2']) {
    await prisma.resource.create({
      data: {
        name: courtName,
        slotMinutes: 60,
        businessId: venue.id,
        branchId: venueBranch.id,
        openingHours: { create: openingHoursForAllWeek },
      },
    });
  }

  // -------------------------------------------------------------------------
  // Extra discovery businesses so the mobile home feed looks realistic.
  // Each gets a staff owner, a service, and a walk-in queue (+ a bookable
  // "table/seat" resource) so Join Queue / Reserve both work end-to-end.
  // -------------------------------------------------------------------------
  const discovery: {
    name: string;
    category: string;
    rating: number;
    address: string;
    description: string;
    imageUrl: string;
    serviceName: string;
    queueName: string;
    resourceName: string;
    email: string;
  }[] = [
    {
      name: 'Sizzle & Grill Bistro',
      category: 'Restaurants',
      rating: 4.8,
      address: 'The Terraces, Ayala Center Cebu, Cebu Business Park, Cebu City',
      description:
        'Handcrafted premium burgers, wood-fired grills, and fresh local organic ingredients in a high-energy space.',
      imageUrl:
        'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&q=60',
      serviceName: 'Standard Dining Table',
      queueName: 'Walk-in Seating',
      resourceName: 'Dining Table',
      email: 'owner@sizzle.test',
    },
    {
      name: 'Nail Haven Spa',
      category: 'Salons',
      rating: 4.9,
      address: 'Banilad Town Centre, Banilad, Cebu City, Cebu',
      description: 'Relaxing manicures, pedicures, and nail art by expert technicians.',
      imageUrl:
        'https://images.unsplash.com/photo-1604654894610-df63bc536371?w=800&q=60',
      serviceName: 'Manicure',
      queueName: 'Walk-in Queue',
      resourceName: 'Spa Chair',
      email: 'owner@nailhaven.test',
    },
    {
      name: 'Classic Cuts Barbershop',
      category: 'Salons',
      rating: 4.9,
      address: 'Colon Street, Cebu City, Cebu',
      description: 'Traditional cuts, fades, and hot-towel shaves.',
      imageUrl:
        'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=800&q=60',
      serviceName: 'Haircut',
      queueName: 'Barber Queue',
      resourceName: 'Barber Chair',
      email: 'owner@classiccuts.test',
    },
    {
      name: 'Pasta & Co',
      category: 'Restaurants',
      rating: 4.6,
      address: 'Mango Avenue, Cebu City, Cebu',
      description: 'Fresh handmade pasta and wood-oven pizzas.',
      imageUrl:
        'https://images.unsplash.com/photo-1551183053-bf91a1d81141?w=800&q=60',
      serviceName: 'Dinner Table',
      queueName: 'Walk-in Seating',
      resourceName: 'Dining Table',
      email: 'owner@pastaco.test',
    },
    {
      name: 'Metro Dental Care',
      category: 'Clinics',
      rating: 4.7,
      address: 'A.S. Fortuna Street, Mandaue City, Cebu',
      description: 'Modern dental clinic for cleanings, checkups, and procedures.',
      imageUrl:
        'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?w=800&q=60',
      serviceName: 'Dental Checkup',
      queueName: 'Patient Queue',
      resourceName: 'Dental Chair',
      email: 'owner@metrodental.test',
    },
  ];

  for (const d of discovery) {
    const biz = await prisma.business.create({
      data: {
        name: d.name,
        description: d.description,
        address: d.address,
        category: d.category,
        rating: d.rating,
        imageUrl: d.imageUrl,
      },
    });
    const branch = await prisma.branch.create({
      data: {
        name: 'Main Branch',
        address: d.address,
        isPrimary: true,
        businessId: biz.id,
      },
    });
    await prisma.staff.create({
      data: {
        email: d.email,
        passwordHash: password,
        name: `${d.name} Owner`,
        role: 'OWNER',
        businessId: biz.id,
      },
    });
    const service = await prisma.service.create({
      data: { name: d.serviceName, businessId: biz.id, branchId: branch.id },
    });
    await prisma.queue.create({
      data: {
        name: d.queueName,
        businessId: biz.id,
        branchId: branch.id,
        serviceId: service.id,
      },
    });
    await prisma.resource.create({
      data: {
        name: d.resourceName,
        slotMinutes: 60,
        businessId: biz.id,
        branchId: branch.id,
        openingHours: { create: openingHoursForAllWeek },
      },
    });
  }

  // -------------------------------------------------------------------------
  // A couple of demo customers. The first one has unlimited AI access.
  // -------------------------------------------------------------------------
  await prisma.customer.createMany({
    data: [
      { phone: '+639170000001', name: 'Juan dela Cruz', aiUnlimited: true },
      { phone: '+639170000002', name: 'Maria Clara' },
    ],
  });

  // Seeded demo data is pre-verified so it shows up in the customer app:
  // mark every business manually verified and every owner's email verified.
  await prisma.business.updateMany({ data: { verified: true } });
  await prisma.staff.updateMany({ data: { emailVerified: true } });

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
