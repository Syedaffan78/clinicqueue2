import bcrypt from 'bcryptjs';
import { PrismaClient, type PlanTier } from '@prisma/client';
import { buildDefaultRolePermissions, MODULE_CATALOG, PLAN_ENTITLEMENTS } from '../src/lib/domain';

const prisma = new PrismaClient();

async function seedClinic(opts: {
  slug: string;
  name: string;
  plan: PlanTier;
  phone: string;
  upiId: string;
  adminEmail: string;
  doctors: Array<{ name: string; specialty: string; email: string }>;
  receptionEmail: string;
}) {
  const ent = PLAN_ENTITLEMENTS[opts.plan];
  const renewsAt = new Date(Date.now() + 30 * 86_400_000);

  const clinic = await prisma.clinic.upsert({
    where: { slug: opts.slug },
    update: {},
    create: {
      slug: opts.slug,
      name: opts.name,
      plan: opts.plan,
      phone: opts.phone,
      upiId: opts.upiId,
      renewsAt,
      maxDoctors: ent.maxDoctors,
      dailyTokenCap: ent.dailyTokenCap,
      status: 'ACTIVE',
    },
  });

  for (const mod of MODULE_CATALOG) {
    await prisma.clinicModule.upsert({
      where: { clinicId_moduleKey: { clinicId: clinic.id, moduleKey: mod.key } },
      update: {},
      create: {
        clinicId: clinic.id,
        moduleKey: mod.key,
        enabled: ent.defaultModules.includes(mod.key),
      },
    });
  }

  for (const rp of buildDefaultRolePermissions(clinic.id)) {
    await prisma.rolePermission.upsert({
      where: {
        clinicId_role_moduleKey: {
          clinicId: rp.clinicId,
          role: rp.role,
          moduleKey: rp.moduleKey,
        },
      },
      update: {},
      create: rp,
    });
  }

  const pwHash = await bcrypt.hash('Demo@1234', 10);

  await prisma.user.upsert({
    where: { email: opts.adminEmail },
    update: {},
    create: {
      email: opts.adminEmail,
      name: `${opts.name} Admin`,
      passwordHash: pwHash,
      role: 'CLINIC_ADMIN',
      clinicId: clinic.id,
    },
  });

  await prisma.user.upsert({
    where: { email: opts.receptionEmail },
    update: {},
    create: {
      email: opts.receptionEmail,
      name: 'Front Desk Reception',
      passwordHash: pwHash,
      role: 'RECEPTIONIST',
      clinicId: clinic.id,
    },
  });

  for (const d of opts.doctors) {
    const docUser = await prisma.user.upsert({
      where: { email: d.email },
      update: {},
      create: {
        email: d.email,
        name: d.name,
        passwordHash: pwHash,
        role: 'DOCTOR',
        clinicId: clinic.id,
      },
    });
    const existingDoc = await prisma.doctor.findUnique({ where: { userId: docUser.id } });
    if (!existingDoc) {
      await prisma.doctor.create({
        data: {
          clinicId: clinic.id,
          userId: docUser.id,
          name: d.name,
          specialty: d.specialty,
          defaultMins: 10,
          shifts: ['Morning', 'Evening'],
        },
      });
    }
  }

  return clinic;
}

async function main() {
  const superHash = await bcrypt.hash('SuperAdmin@1234', 10);
  await prisma.user.upsert({
    where: { email: 'superadmin@queueflow.hms' },
    update: {},
    create: {
      email: 'superadmin@queueflow.hms',
      name: 'Platform Super Admin',
      passwordHash: superHash,
      role: 'SUPER_ADMIN',
      clinicId: null,
    },
  });

  await seedClinic({
    slug: 'sharma-clinic',
    name: 'Sharma Clinic',
    plan: 'BASIC',
    phone: '+91 98450 22110',
    upiId: 'sharmaclinic@upi',
    adminEmail: 'admin@sharma.hms',
    receptionEmail: 'desk@sharma.hms',
    doctors: [
      { name: 'Dr. Rakesh Sharma', specialty: 'General Physician', email: 'dr.sharma@sharma.hms' },
    ],
  });

  await seedClinic({
    slug: 'nirmal-clinic',
    name: 'Nirmal Multispeciality Clinic',
    plan: 'PRO',
    phone: '+91 98450 33220',
    upiId: 'nirmalclinic@upi',
    adminEmail: 'admin@nirmal.hms',
    receptionEmail: 'desk@nirmal.hms',
    doctors: [
      { name: 'Dr. Anjali Deshpande', specialty: 'General Medicine', email: 'dr.anjali@nirmal.hms' },
      { name: 'Dr. Vikram Rao', specialty: 'Orthopaedics', email: 'dr.vikram@nirmal.hms' },
    ],
  });

  const sanjeevani = await seedClinic({
    slug: 'sanjeevani-hospital',
    name: 'Sanjeevani Hospital',
    plan: 'ULTRA',
    phone: '+91 98450 77880',
    upiId: 'sanjeevani@upi',
    adminEmail: 'admin@sanjeevani.hms',
    receptionEmail: 'desk@sanjeevani.hms',
    doctors: [
      { name: 'Dr. Meera Iyer', specialty: 'General Medicine', email: 'dr.meera@sanjeevani.hms' },
      { name: 'Dr. Arjun Nair', specialty: 'Cardiology', email: 'dr.arjun@sanjeevani.hms' },
    ],
  });

  const staffHash = await bcrypt.hash('Demo@1234', 10);
  await prisma.user.upsert({
    where: { email: 'pharmacy@sanjeevani.hms' },
    update: {},
    create: {
      email: 'pharmacy@sanjeevani.hms',
      name: 'Sanjeevani Pharmacist',
      passwordHash: staffHash,
      role: 'PHARMACIST',
      clinicId: sanjeevani.id,
    },
  });
  await prisma.user.upsert({
    where: { email: 'lab@sanjeevani.hms' },
    update: {},
    create: {
      email: 'lab@sanjeevani.hms',
      name: 'Sanjeevani Lab Tech',
      passwordHash: staffHash,
      role: 'LAB_TECH',
      clinicId: sanjeevani.id,
    },
  });

  const meds = [
    { name: 'Tab. Paracetamol 650mg', sku: 'MED-001', stockQty: 240, unitPrice: 15 },
    { name: 'Cap. Amoxicillin 500mg', sku: 'MED-002', stockQty: 120, unitPrice: 45 },
    { name: 'Tab. Cetirizine 10mg', sku: 'MED-003', stockQty: 180, unitPrice: 12 },
  ];
  for (const m of meds) {
    await prisma.medication.upsert({
      where: { clinicId_sku: { clinicId: sanjeevani.id, sku: m.sku } },
      update: {},
      create: { clinicId: sanjeevani.id, ...m },
    });
  }

  console.log('Seeded QueueFlow HMS SaaS successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
