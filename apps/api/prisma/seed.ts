import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { slugifyName } from '../src/common/slug.js';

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
  // (Used for bookable resource OpeningHours.)
  const openingHoursForAllWeek = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    openMinute: 8 * 60,
    closeMinute: 20 * 60,
  }));

  const randInt = (min: number, max: number) =>
    min + Math.floor(Math.random() * (max - min + 1));

  // Generate a randomized weekly BusinessHours schedule (PH-local minutes from
  // midnight). Each business opens somewhere 6:00-10:00 and closes 17:00-22:00,
  // with a chance of being closed on one or two days (no row = closed). The
  // varied windows mean some businesses read "open" and others "closed"
  // depending on the current time of day.
  const makeWeeklyHours = (
    businessId: string,
    branchId: string,
  ): {
    dayOfWeek: number;
    openMinute: number;
    closeMinute: number;
    businessId: string;
    branchId: string;
  }[] => {
    const openMinute = randInt(6, 10) * 60; // 06:00..10:00
    const closeMinute = randInt(17, 22) * 60; // 17:00..22:00
    // Pick 0-2 random days to be fully closed (e.g. a weekly rest day).
    const closedDays = new Set<number>();
    const numClosed = randInt(0, 2);
    while (closedDays.size < numClosed) closedDays.add(randInt(0, 6));
    const rows = [];
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
      if (closedDays.has(dayOfWeek)) continue;
      rows.push({ dayOfWeek, openMinute, closeMinute, businessId, branchId });
    }
    return rows;
  };

  // Collects (businessId, branchId) pairs to backfill BusinessHours after all
  // businesses + branches exist.
  const hoursTargets: { businessId: string; branchId: string }[] = [];

  // -------------------------------------------------------------------------
  // Business 1: a clinic (queue-focused)
  // -------------------------------------------------------------------------
  const clinic = await prisma.business.create({
    data: {
      name: 'Sunrise Medical Clinic',
      slug: slugifyName('Sunrise Medical Clinic'),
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
  hoursTargets.push({ businessId: clinic.id, branchId: clinicBranch.id });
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
  // Several services, each with its own queue, so the Daily Statistics
  // "Service Breakdown" has variety. Captured below to backfill history.
  const clinicServiceNames = [
    'General Consultation',
    'Laboratory Test',
    'Vaccination',
    'Dental Checkup',
  ];
  const sunriseQueues: { id: string; serviceId: string; serviceName: string }[] =
    [];
  for (const name of clinicServiceNames) {
    const service = await prisma.service.create({
      data: { name, businessId: clinic.id, branchId: clinicBranch.id },
    });
    const queue = await prisma.queue.create({
      data: {
        name: `${name} Queue`,
        businessId: clinic.id,
        branchId: clinicBranch.id,
        serviceId: service.id,
      },
    });
    sunriseQueues.push({ id: queue.id, serviceId: service.id, serviceName: name });
  }

  // Bookable consultation rooms so Sunrise also supports reservations.
  const sunriseResources: { id: string }[] = [];
  for (const roomName of ['Consultation Room A', 'Consultation Room B']) {
    const room = await prisma.resource.create({
      data: {
        name: roomName,
        slotMinutes: 30,
        businessId: clinic.id,
        branchId: clinicBranch.id,
        openingHours: { create: openingHoursForAllWeek },
      },
    });
    sunriseResources.push({ id: room.id });
  }

  // -------------------------------------------------------------------------
  // Business 2: a pickleball venue (reservation-focused)
  // -------------------------------------------------------------------------
  const venue = await prisma.business.create({
    data: {
      name: 'Ace Pickleball Courts',
      slug: slugifyName('Ace Pickleball Courts'),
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
  hoursTargets.push({ businessId: venue.id, branchId: venueBranch.id });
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
        slug: slugifyName(d.name),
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
    hoursTargets.push({ businessId: biz.id, branchId: branch.id });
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
  // Commute terminal: a public-transport queue hub at the Ayala Center Cebu
  // terminal. Each route is its own queue, named by its bus/route code, so a
  // commuter can line up for a specific destination. Walk-in only (no bookable
  // resource) — you queue, you board.
  // -------------------------------------------------------------------------
  const terminal = await prisma.business.create({
    data: {
      name: 'Ayala Terminal Commute Hub',
      slug: slugifyName('Ayala Terminal Commute Hub'),
      description:
        'Public transport queue hub at the Ayala Center Cebu terminal. '
        + 'Line up by route code for buses and modern jeepneys to your destination.',
      address: 'Ayala Center Cebu Terminal, Cebu Business Park, Cebu City, Cebu',
      phone: '+63 32 888 2000',
      category: 'Commute',
      rating: 4.5,
      imageUrl:
        'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&q=60',
    },
  });
  const terminalBranch = await prisma.branch.create({
    data: {
      name: 'Ayala Terminal',
      address: terminal.address,
      phone: terminal.phone,
      isPrimary: true,
      businessId: terminal.id,
    },
  });
  hoursTargets.push({ businessId: terminal.id, branchId: terminalBranch.id });
  await prisma.staff.create({
    data: {
      email: 'owner@ayalaterminal.test',
      passwordHash: password,
      name: 'Ayala Terminal Dispatcher',
      role: 'OWNER',
      businessId: terminal.id,
    },
  });

  // Bus/route codes -> destination. The queue name is the boarding code so the
  // commuter lines up for the exact route they need.
  const busRoutes: { code: string; destination: string }[] = [
    { code: '04L', destination: 'Lahug – IT Park' },
    { code: '13C', destination: 'Colon – Carbon' },
    { code: '17B', destination: 'Talamban' },
    { code: '22I', destination: 'Mandaue – Consolacion' },
    { code: 'MyBus N', destination: 'SM Seaside (North)' },
    { code: 'MyBus S', destination: 'SM City Cebu (South)' },
  ];
  const terminalQueues: { id: string; serviceId: string; code: string }[] = [];
  for (const route of busRoutes) {
    // A service per route keeps the destination readable in the dashboard,
    // while the queue carries the boarding code commuters look for.
    const service = await prisma.service.create({
      data: {
        name: `${route.code} → ${route.destination}`,
        businessId: terminal.id,
        branchId: terminalBranch.id,
      },
    });
    const queue = await prisma.queue.create({
      data: {
        name: route.code,
        businessId: terminal.id,
        branchId: terminalBranch.id,
        serviceId: service.id,
      },
    });
    terminalQueues.push({
      id: queue.id,
      serviceId: service.id,
      code: route.code,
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

  // Randomized weekly operating hours (PH-local) for every business, so the
  // customer app shows a realistic mix of open/closed businesses.
  for (const t of hoursTargets) {
    await prisma.businessHours.createMany({
      data: makeWeeklyHours(t.businessId, t.branchId),
    });
  }

  // Seeded demo data is pre-verified so it shows up in the customer app:
  // mark every business manually verified and every owner's email verified.
  // Also put them on the HIGH plan so the demo shows every feature
  // (statistics, demand forecast, daily insights) without plan gating.
  await prisma.business.updateMany({ data: { verified: true, plan: 'HIGH' } });
  await prisma.staff.updateMany({ data: { emailVerified: true } });

  // -------------------------------------------------------------------------
  // Backfill ~30 days of historical tickets for Sunrise Medical Clinic so the
  // Daily Statistics page (served count, avg wait, no-shows, completion rate,
  // busiest hours, service breakdown) has realistic data to render.
  // -------------------------------------------------------------------------
  if (sunriseQueues.length > 0) {
    await seedClinicStatistics({
      businessId: clinic.id,
      branchId: clinicBranch.id,
      queues: sunriseQueues,
    });
  }

  // Live operational data for Sunrise Medical Clinic: current waiting lines,
  // pending + booked reservations, and a few complaints — so the dashboard's
  // Live Queues, Reservations, and Complaints views have content to show.
  await seedClinicLiveData({
    businessId: clinic.id,
    branchId: clinicBranch.id,
    queues: sunriseQueues,
    resourceIds: sunriseResources.map((r) => r.id),
  });

  // -------------------------------------------------------------------------
  // Fill the commute terminal's route queues with people currently waiting to
  // board, so each bus-code queue has a live line in the dashboard + app.
  // -------------------------------------------------------------------------
  if (terminalQueues.length > 0) {
    await seedCommuteQueues(terminal.id, terminalBranch.id, terminalQueues);
  }

  // Give every queue a public "scan to join" token so the dashboard QR works
  // out of the box for the demo. (base64url of 16 random bytes.)
  const allQueues = await prisma.queue.findMany({ select: { id: true } });
  for (const q of allQueues) {
    await prisma.queueJoinToken.upsert({
      where: { queueId: q.id },
      update: {},
      create: {
        queueId: q.id,
        token: randomBytes(16).toString('base64url'),
      },
    });
  }
  console.log(`Seeded join tokens for ${allQueues.length} queues.`);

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

/**
 * Seed each commute route queue with a live line of waiting commuters. Each
 * queue gets a handful of WAITING tickets with sequential positions (1 = next
 * to board) and staggered arrival times, plus a few already-DONE tickets so
 * the dashboard shows some throughput. Uses a dedicated pool of commuter
 * customers so the two demo customers aren't spread thin.
 */
async function seedCommuteQueues(
  businessId: string,
  branchId: string,
  queues: { id: string; serviceId: string; code: string }[],
): Promise<void> {
  // A pool of commuter customers to populate the lines.
  const commuterData = Array.from({ length: 40 }, (_, i) => ({
    phone: `+63918${String(1000000 + i).padStart(7, '0')}`,
    name: `Commuter ${i + 1}`,
  }));
  await prisma.customer.createMany({ data: commuterData, skipDuplicates: true });
  const commuters = await prisma.customer.findMany({
    where: { phone: { in: commuterData.map((c) => c.phone) } },
    select: { id: true },
  });
  const commuterIds = commuters.map((c) => c.id);
  if (commuterIds.length === 0) return;

  const pick = <T>(arr: T[]): T =>
    arr[Math.floor(Math.random() * arr.length)] as T;
  const now = Date.now();

  for (const q of queues) {
    let number = 0;

    // A few already-boarded (DONE) tickets earlier today for throughput.
    const doneCount = 2 + Math.floor(Math.random() * 4); // 2-5
    for (let i = 0; i < doneCount; i++) {
      number += 1;
      const createdAt = new Date(now - (90 - i * 10) * 60_000);
      const calledAt = new Date(createdAt.getTime() + 8 * 60_000);
      await prisma.ticket.create({
        data: {
          queueId: q.id,
          businessId,
          branchId,
          customerId: pick(commuterIds),
          serviceId: q.serviceId,
          number,
          position: 0,
          status: 'DONE',
          createdAt,
          calledAt,
          servedAt: calledAt,
          doneAt: new Date(calledAt.getTime() + 2 * 60_000),
        },
      });
    }

    // The live line: 3-8 people currently WAITING, position 1 = next.
    const waitingCount = 3 + Math.floor(Math.random() * 6); // 3-8
    // Avoid giving the same commuter two active tickets in one queue.
    const pool = [...commuterIds].sort(() => Math.random() - 0.5);
    for (let pos = 1; pos <= waitingCount; pos++) {
      number += 1;
      const customerId = pool[(pos - 1) % pool.length] as string;
      const createdAt = new Date(now - (waitingCount - pos + 1) * 4 * 60_000);
      await prisma.ticket.create({
        data: {
          queueId: q.id,
          businessId,
          branchId,
          customerId,
          serviceId: q.serviceId,
          number,
          position: pos,
          status: 'WAITING',
          createdAt,
        },
      });
    }
  }

  console.log(
    `Seeded live waiting lines across ${queues.length} commute route queues.`,
  );
}

/**
 * Seed live operational data for Sunrise Medical Clinic: current waiting lines
 * (incl. one being served per queue), upcoming reservations (PENDING awaiting
 * approval + already BOOKED), and a few complaints (OPEN + RESOLVED). This
 * populates the dashboard's Live Queues, Reservations, and Complaints views.
 */
async function seedClinicLiveData(clinic: {
  businessId: string;
  branchId: string;
  queues: { id: string; serviceId: string; serviceName: string }[];
  resourceIds: string[];
}): Promise<void> {
  const customers = await prisma.customer.findMany({ select: { id: true } });
  if (customers.length === 0) return;
  const pick = <T>(arr: T[]): T =>
    arr[Math.floor(Math.random() * arr.length)] as T;
  const customerIds = customers.map((c) => c.id);
  const now = Date.now();

  // --- Live queue lines -----------------------------------------------------
  // The historical backfill already used ticket numbers on these queues, so
  // continue numbering from the current max per queue.
  for (const q of clinic.queues) {
    const last = await prisma.ticket.findFirst({
      where: { queueId: q.id },
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    let number = last?.number ?? 0;

    // One customer currently being served (CALLED).
    number += 1;
    const calledCreated = new Date(now - 15 * 60_000);
    await prisma.ticket.create({
      data: {
        queueId: q.id,
        businessId: clinic.businessId,
        branchId: clinic.branchId,
        customerId: pick(customerIds),
        serviceId: q.serviceId,
        number,
        position: 0,
        status: 'CALLED',
        createdAt: calledCreated,
        calledAt: new Date(now - 2 * 60_000),
      },
    });

    // 2-6 people waiting, position 1 = next.
    const waiting = 2 + Math.floor(Math.random() * 5);
    const pool = [...customerIds].sort(() => Math.random() - 0.5);
    for (let pos = 1; pos <= waiting; pos++) {
      number += 1;
      await prisma.ticket.create({
        data: {
          queueId: q.id,
          businessId: clinic.businessId,
          branchId: clinic.branchId,
          customerId: pool[(pos - 1) % pool.length] as string,
          serviceId: q.serviceId,
          number,
          position: pos,
          status: 'WAITING',
          createdAt: new Date(now - (waiting - pos + 1) * 3 * 60_000),
        },
      });
    }
  }

  // --- Reservations (PENDING awaiting approval + BOOKED) --------------------
  // Rooms are 30-min slots, open 08:00-20:00 PH. Build future slots on the
  // next few days. startTime is the real UTC instant for the PH-local slot.
  const PH_OFFSET_MS = 8 * 60 * 60 * 1000;
  const nowPh = new Date(now + PH_OFFSET_MS);
  const phMidnightUtc = (dayOffset: number) =>
    Date.UTC(
      nowPh.getUTCFullYear(),
      nowPh.getUTCMonth(),
      nowPh.getUTCDate() + dayOffset,
    ) - PH_OFFSET_MS;

  const resStatuses: ('PENDING' | 'BOOKED')[] = [
    'PENDING',
    'PENDING',
    'PENDING',
    'BOOKED',
    'BOOKED',
  ];
  const resNotes = [
    'First visit, please confirm parking.',
    'Follow-up checkup.',
    'Prefer the earliest available doctor.',
    null,
    'Bringing a senior citizen ID for discount.',
  ];
  let noteIdx = 0;
  for (const resourceId of clinic.resourceIds) {
    for (let i = 0; i < resStatuses.length; i++) {
      // Spread across the next 3 days at varied open-hour slots.
      const dayOffset = 1 + (i % 3);
      const slotHour = 9 + i * 2; // 9,11,13,15,17 — inside 08:00-20:00
      const startMs =
        phMidnightUtc(dayOffset) + slotHour * 60 * 60_000;
      const start = new Date(startMs);
      const end = new Date(startMs + 30 * 60_000);
      try {
        await prisma.reservation.create({
          data: {
            resourceId,
            businessId: clinic.businessId,
            branchId: clinic.branchId,
            customerId: pick(customerIds),
            startTime: start,
            endTime: end,
            status: resStatuses[i],
            notes: resNotes[noteIdx % resNotes.length],
          },
        });
      } catch {
        // Ignore the rare unique-slot collision across rooms.
      }
      noteIdx += 1;
    }
  }

  // --- Complaints (OPEN + RESOLVED, some with replies) ----------------------
  const complaints: {
    subject: string;
    message: string;
    status: 'OPEN' | 'RESOLVED';
    reply?: string;
    daysAgo: number;
  }[] = [
    {
      subject: 'Long wait despite appointment',
      message:
        'I had a 10am slot but waited almost an hour before being called. '
        + 'Please improve scheduling.',
      status: 'OPEN',
      daysAgo: 1,
    },
    {
      subject: 'Front desk was unresponsive',
      message:
        'Nobody answered the phone when I tried to reschedule my lab test.',
      status: 'OPEN',
      daysAgo: 3,
    },
    {
      subject: 'Billing discrepancy',
      message: 'I was charged for a service I did not receive.',
      status: 'RESOLVED',
      reply:
        'Apologies for the mix-up — we have refunded the amount to your account.',
      daysAgo: 8,
    },
    {
      subject: 'Great service, minor AC issue',
      message: 'The waiting room was a bit warm. Otherwise excellent care!',
      status: 'RESOLVED',
      reply: 'Thanks for the feedback — the AC has been serviced.',
      daysAgo: 12,
    },
  ];
  for (const c of complaints) {
    const createdAt = new Date(now - c.daysAgo * 24 * 60 * 60_000);
    await prisma.complaint.create({
      data: {
        subject: c.subject,
        message: c.message,
        status: c.status,
        reply: c.reply ?? null,
        repliedAt: c.reply ? new Date(createdAt.getTime() + 60 * 60_000) : null,
        resolvedAt:
          c.status === 'RESOLVED'
            ? new Date(createdAt.getTime() + 2 * 60 * 60_000)
            : null,
        businessId: clinic.businessId,
        branchId: clinic.branchId,
        customerId: pick(customerIds),
        createdAt,
      },
    });
  }

  console.log(
    `Seeded live data for Sunrise Medical Clinic: waiting lines, reservations, complaints.`,
  );
}

/**
 * Generate ~30 days of resolved tickets for Sunrise Medical Clinic so the
 * statistics dashboard has believable numbers. Tickets are distributed across
 * clinic hours (with mid-morning and late-afternoon peaks), split across the
 * clinic's service queues, and resolved as mostly DONE with a realistic
 * sprinkle of NO_SHOW and CANCELLED. Hours are Philippine-local (UTC+8) to
 * line up with the analytics service's PH-local day/hour bucketing.
 */
const PH_OFFSET_MS = 8 * 60 * 60 * 1000;

async function seedClinicStatistics(clinic: {
  businessId: string;
  branchId: string;
  queues: { id: string; serviceId: string; serviceName: string }[];
}): Promise<void> {
  const customers = await prisma.customer.findMany({ select: { id: true } });
  if (customers.length === 0) return;
  const customerIds = customers.map((c) => c.id);

  // Hour-of-day weighting in Philippine local time: clinic runs ~8:00-20:00,
  // busiest late morning (~10-11) and late afternoon (~16-17).
  const hourWeights: Record<number, number> = {
    8: 2, 9: 4, 10: 7, 11: 8, 12: 5, 13: 4,
    14: 5, 15: 6, 16: 8, 17: 7, 18: 4, 19: 2,
  };
  const weightedHours: number[] = [];
  for (const [hour, weight] of Object.entries(hourWeights)) {
    for (let i = 0; i < weight; i++) weightedHours.push(Number(hour));
  }
  const pick = <T>(arr: T[]): T =>
    arr[Math.floor(Math.random() * arr.length)] as T;

  const DAYS = 30;
  // Start of today in PH local time, as a real UTC instant.
  const now = new Date();
  const nowPh = new Date(now.getTime() + PH_OFFSET_MS);
  const todayPhMidnightUtc = new Date(
    Date.UTC(
      nowPh.getUTCFullYear(),
      nowPh.getUTCMonth(),
      nowPh.getUTCDate(),
    ) - PH_OFFSET_MS,
  );

  // Per-queue running ticket number (unique per queue).
  const ticketNo = new Map<string, number>(
    clinic.queues.map((q) => [q.id, 0]),
  );

  type TicketSeed = {
    number: number;
    position: number;
    status: 'DONE' | 'NO_SHOW' | 'CANCELLED';
    createdAt: Date;
    updatedAt: Date;
    calledAt: Date | null;
    servedAt: Date | null;
    doneAt: Date | null;
    queueId: string;
    businessId: string;
    branchId: string;
    customerId: string;
    serviceId: string;
  };
  const rows: TicketSeed[] = [];

  for (let dayOffset = DAYS - 1; dayOffset >= 0; dayOffset--) {
    // PH-local midnight for this day, as a real UTC instant.
    const dayStart = new Date(
      todayPhMidnightUtc.getTime() - dayOffset * 24 * 60 * 60 * 1000,
    );
    // PH-local day-of-week (shift into PH wall-clock, then read the weekday).
    const dow = new Date(dayStart.getTime() + PH_OFFSET_MS).getUTCDay();
    // 8-16 patients per day, a touch fewer on weekends.
    const isWeekend = dow === 0 || dow === 6;
    const base = isWeekend ? 6 : 11;
    const count = base + Math.floor(Math.random() * 6);

    for (let i = 0; i < count; i++) {
      const q = pick(clinic.queues);
      const hour = pick(weightedHours);
      const minute = Math.floor(Math.random() * 60);

      // hour/minute are PH-local; the real instant is that minus the offset.
      const createdAt = new Date(
        dayStart.getTime() + (hour * 60 + minute) * 60_000,
      );

      // Wait 3-35 min before being called.
      const waitMin = 3 + Math.floor(Math.random() * 33);
      const calledAt = new Date(createdAt.getTime() + waitMin * 60000);
      // Service takes 10-45 min.
      const serviceMin = 10 + Math.floor(Math.random() * 36);
      const doneAt = new Date(calledAt.getTime() + serviceMin * 60000);

      // Outcome mix: ~82% DONE, ~11% NO_SHOW, ~7% CANCELLED.
      const r = Math.random();
      const n = (ticketNo.get(q.id) ?? 0) + 1;
      ticketNo.set(q.id, n);

      const common = {
        number: n,
        position: 0,
        queueId: q.id,
        businessId: clinic.businessId,
        branchId: clinic.branchId,
        customerId: pick(customerIds),
        serviceId: q.serviceId,
      };

      if (r < 0.82) {
        rows.push({
          ...common,
          status: 'DONE',
          createdAt,
          calledAt,
          servedAt: calledAt,
          doneAt,
          updatedAt: doneAt,
        });
      } else if (r < 0.93) {
        // No-show: called but never served; doneAt marks resolution.
        const resolvedAt = new Date(calledAt.getTime() + 10 * 60000);
        rows.push({
          ...common,
          status: 'NO_SHOW',
          createdAt,
          calledAt,
          servedAt: null,
          doneAt: resolvedAt,
          updatedAt: resolvedAt,
        });
      } else {
        // Cancelled before being called; analytics keys cancellations on updatedAt.
        const cancelledAt = new Date(createdAt.getTime() + waitMin * 60000);
        rows.push({
          ...common,
          status: 'CANCELLED',
          createdAt,
          calledAt: null,
          servedAt: null,
          doneAt: null,
          updatedAt: cancelledAt,
        });
      }
    }
  }

  await prisma.ticket.createMany({ data: rows });
  console.log(
    `Seeded ${rows.length} historical tickets for Sunrise Medical Clinic statistics.`,
  );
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
