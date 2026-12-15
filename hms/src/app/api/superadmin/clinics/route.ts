import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ModuleKey, PlanTier } from '@prisma/client';
import { db } from '@/lib/db';
import { buildDefaultRolePermissions, MODULE_CATALOG, PLAN_ENTITLEMENTS } from '@/lib/domain';
import { requireSuperAdmin } from '@/lib/guard';
import { apiError } from '@/lib/http';

const createClinicSchema = z.object({
  name: z.string().min(2).max(80),
  slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/),
  plan: z.nativeEnum(PlanTier),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(6),
  doctorName: z.string().min(2).max(80),
  phone: z.string().optional(),
  upiId: z.string().optional(),
});

const patchClinicSchema = z.object({
  clinicId: z.string().min(1),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  plan: z.nativeEnum(PlanTier).optional(),
  extendDays: z.number().int().min(1).max(365).optional(),
  moduleToggle: z
    .object({
      moduleKey: z.nativeEnum(ModuleKey),
      enabled: z.boolean(),
    })
    .optional(),
});

export async function GET() {
  try {
    await requireSuperAdmin();
    const clinics = await db.clinic.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        modules: true,
        _count: { select: { doctors: true, patients: true, queueTokens: true, users: true } },
      },
    });
    return NextResponse.json({ clinics });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireSuperAdmin();
    const parsed = createClinicSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const d = parsed.data;
    const ent = PLAN_ENTITLEMENTS[d.plan];
    const pwHash = await bcrypt.hash(d.adminPassword, 10);

    const clinic = await db.$transaction(async (tx) => {
      const created = await tx.clinic.create({
        data: {
          slug: d.slug,
          name: d.name,
          plan: d.plan,
          phone: d.phone ?? '',
          upiId: d.upiId ?? '',
          renewsAt: new Date(Date.now() + 30 * 86_400_000),
          maxDoctors: ent.maxDoctors,
          dailyTokenCap: ent.dailyTokenCap,
        },
      });

      await tx.clinicModule.createMany({
        data: MODULE_CATALOG.map((m) => ({
          clinicId: created.id,
          moduleKey: m.key,
          enabled: ent.defaultModules.includes(m.key),
        })),
      });

      await tx.rolePermission.createMany({
        data: buildDefaultRolePermissions(created.id),
      });

      await tx.user.create({
        data: {
          email: d.adminEmail.toLowerCase().trim(),
          name: `${d.name} Admin`,
          passwordHash: pwHash,
          role: 'CLINIC_ADMIN',
          clinicId: created.id,
        },
      });

      await tx.doctor.create({
        data: {
          clinicId: created.id,
          name: d.doctorName,
          specialty: 'General Physician',
        },
      });

      await tx.auditLog.create({
        data: {
          clinicId: created.id,
          userId: admin.id,
          action: 'CLINIC_PROVISIONED',
          entityType: 'Clinic',
          entityId: created.id,
          metadata: { plan: d.plan, slug: d.slug },
        },
      });

      return created;
    });

    return NextResponse.json({ clinic }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireSuperAdmin();
    const parsed = patchClinicSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;

    if (d.moduleToggle) {
      const mod = await db.clinicModule.upsert({
        where: {
          clinicId_moduleKey: { clinicId: d.clinicId, moduleKey: d.moduleToggle.moduleKey },
        },
        update: { enabled: d.moduleToggle.enabled },
        create: {
          clinicId: d.clinicId,
          moduleKey: d.moduleToggle.moduleKey,
          enabled: d.moduleToggle.enabled,
        },
      });

      await db.auditLog.create({
        data: {
          clinicId: d.clinicId,
          userId: admin.id,
          action: 'MODULE_TOGGLED',
          entityType: 'ClinicModule',
          entityId: mod.id,
          metadata: d.moduleToggle,
        },
      });

      return NextResponse.json({ module: mod });
    }

    const existing = await db.clinic.findUnique({ where: { id: d.clinicId } });
    if (!existing) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 });

    const data: Record<string, unknown> = {};
    if (d.status) data.status = d.status;
    if (d.plan) {
      const ent = PLAN_ENTITLEMENTS[d.plan];
      data.plan = d.plan;
      data.maxDoctors = ent.maxDoctors;
      data.dailyTokenCap = ent.dailyTokenCap;
    }
    if (d.extendDays) {
      const base = Math.max(Date.now(), existing.renewsAt.getTime());
      data.renewsAt = new Date(base + d.extendDays * 86_400_000);
    }

    const updated = await db.clinic.update({
      where: { id: d.clinicId },
      data,
    });

    return NextResponse.json({ clinic: updated });
  } catch (err) {
    return apiError(err);
  }
}
