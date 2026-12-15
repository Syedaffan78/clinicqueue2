import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ModuleKey, UserRole } from '@prisma/client';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

const patchSettingsSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('CLINIC'),
    name: z.string().min(2).max(80),
    phone: z.string().optional(),
    upiId: z.string().optional(),
    opdHours: z.string().optional(),
  }),
  z.object({
    kind: z.literal('ADD_DOCTOR'),
    name: z.string().min(2).max(80),
    specialty: z.string().min(2).max(80),
    defaultMins: z.number().int().min(2).max(60).default(10),
  }),
  z.object({
    kind: z.literal('ADD_STAFF'),
    name: z.string().min(2).max(80),
    email: z.string().email(),
    password: z.string().min(6),
    role: z.enum(['DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECH']),
  }),
  z.object({
    kind: z.literal('PERMISSION'),
    role: z.nativeEnum(UserRole),
    moduleKey: z.nativeEnum(ModuleKey),
    canRead: z.boolean(),
    canCreate: z.boolean(),
    canUpdate: z.boolean(),
    canDelete: z.boolean(),
  }),
]);

export async function GET() {
  try {
    const { clinicId } = await requireTenantSession();
    const [clinic, doctors, staff, modules, rolePermissions] = await Promise.all([
      db.clinic.findUniqueOrThrow({ where: { id: clinicId } }),
      db.doctor.findMany({ where: { clinicId }, orderBy: { createdAt: 'asc' } }),
      db.user.findMany({
        where: { clinicId },
        select: { id: true, name: true, email: true, role: true, isActive: true },
        orderBy: { createdAt: 'asc' },
      }),
      db.clinicModule.findMany({ where: { clinicId } }),
      db.rolePermission.findMany({ where: { clinicId } }),
    ]);

    return NextResponse.json({ clinic, doctors, staff, modules, rolePermissions });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { clinicId, user } = await requireTenantSession();
    if (user.role !== 'CLINIC_ADMIN') {
      return NextResponse.json({ error: 'Clinic Admin access required' }, { status: 403 });
    }

    const parsed = patchSettingsSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;

    if (d.kind === 'CLINIC') {
      const clinic = await db.clinic.update({
        where: { id: clinicId },
        data: {
          name: d.name,
          phone: d.phone ?? '',
          upiId: d.upiId ?? '',
          opdHours: d.opdHours ?? undefined,
        },
      });
      return NextResponse.json({ clinic });
    }

    if (d.kind === 'ADD_DOCTOR') {
      const [clinic, count] = await Promise.all([
        db.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { maxDoctors: true } }),
        db.doctor.count({ where: { clinicId, isActive: true } }),
      ]);
      if (count >= clinic.maxDoctors) {
        return NextResponse.json(
          { error: `Plan allows up to ${clinic.maxDoctors} active doctors` },
          { status: 403 }
        );
      }
      const doctor = await db.doctor.create({
        data: {
          clinicId,
          name: d.name,
          specialty: d.specialty,
          defaultMins: d.defaultMins,
        },
      });
      return NextResponse.json({ doctor }, { status: 201 });
    }

    if (d.kind === 'ADD_STAFF') {
      const pwHash = await bcrypt.hash(d.password, 10);
      const staff = await db.user.create({
        data: {
          clinicId,
          name: d.name,
          email: d.email.toLowerCase().trim(),
          passwordHash: pwHash,
          role: d.role,
        },
        select: { id: true, name: true, email: true, role: true },
      });
      return NextResponse.json({ staff }, { status: 201 });
    }

    const perm = await db.rolePermission.upsert({
      where: {
        clinicId_role_moduleKey: {
          clinicId,
          role: d.role,
          moduleKey: d.moduleKey,
        },
      },
      update: {
        canRead: d.canRead,
        canCreate: d.canCreate,
        canUpdate: d.canUpdate,
        canDelete: d.canDelete,
      },
      create: {
        clinicId,
        role: d.role,
        moduleKey: d.moduleKey,
        canRead: d.canRead,
        canCreate: d.canCreate,
        canUpdate: d.canUpdate,
        canDelete: d.canDelete,
      },
    });
    return NextResponse.json({ permission: perm });
  } catch (err) {
    return apiError(err);
  }
}
