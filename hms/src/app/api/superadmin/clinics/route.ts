import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ModuleKey, PlanTier, Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import {
  buildDefaultRolePermissions,
  DEFAULT_SHIFT_TIMINGS,
  formatOpdHoursFromShifts,
  MODULE_CATALOG,
  PLAN_ENTITLEMENTS,
} from '@/lib/domain';
import { requireSuperAdmin } from '@/lib/guard';
import { apiError } from '@/lib/http';
import { sendWelcomeEmail } from '@/lib/email';
import { verifyEmailDeliverable } from '@/lib/email-server';

const permissionItemSchema = z.object({
  moduleKey: z.nativeEnum(ModuleKey),
  canRead: z.boolean(),
  canCreate: z.boolean(),
  canUpdate: z.boolean(),
  canDelete: z.boolean(),
});

const receptionistInputSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(6),
  permissions: z.array(permissionItemSchema).optional(),
});

const createClinicSchema = z.object({
  name: z.string().min(2).max(80),
  slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/),
  plan: z.nativeEnum(PlanTier),
  phone: z.string().optional(),
  address: z.string().optional(),
  tagline: z.string().optional(),
  logoUrl: z.string().optional(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  upiId: z.string().optional(),
  enabledModules: z.array(z.nativeEnum(ModuleKey)).optional(),
  shiftTimings: z
    .object({
      Morning: z.object({ start: z.string(), end: z.string(), enabled: z.boolean() }),
      Evening: z.object({ start: z.string(), end: z.string(), enabled: z.boolean() }),
    })
    .optional(),
  adminEmail: z.string().email().optional(),
  adminPassword: z.string().min(6).optional(),
  doctorName: z.string().min(2).max(80),
  doctorSpecialty: z.string().min(2).max(80).optional(),
  doctorFee: z.number().int().min(0).max(50000).optional(),
  doctorDefaultMins: z.number().int().min(2).max(60).optional(),
  doctorEmail: z.string().email(),
  doctorPassword: z.string().min(6),
  receptionists: z.array(receptionistInputSchema).min(1),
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
  branding: z
    .object({
      name: z.string().min(2).max(80).optional(),
      phone: z.string().optional(),
      address: z.string().optional(),
      tagline: z.string().optional(),
      logoUrl: z.string().optional(),
      brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      upiId: z.string().optional(),
    })
    .optional(),
  addReceptionist: receptionistInputSchema.optional(),
  updateUserPermissions: z
    .object({
      userId: z.string().min(1),
      permissions: z.array(permissionItemSchema),
    })
    .optional(),
  toggleUser: z
    .object({
      userId: z.string().min(1),
      isActive: z.boolean(),
    })
    .optional(),
  resetPassword: z
    .object({
      userId: z.string().min(1),
      newPassword: z.string().min(6, 'Password must be at least 6 characters').max(100),
    })
    .optional(),
  updateUserEmail: z
    .object({
      userId: z.string().min(1),
      newEmail: z.string().email('Enter a valid email address'),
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
        doctors: {
          select: {
            id: true,
            name: true,
            specialty: true,
            consultationFee: true,
            doctorState: true,
            userId: true,
          },
        },
        users: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
            userPermissions: true,
          },
        },
        _count: { select: { doctors: true, patients: true, queueTokens: true, users: true, invoices: true } },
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
    const emailsToCheck = [
      d.doctorEmail,
      ...(d.adminEmail ? [d.adminEmail] : []),
      ...d.receptionists.map((r) => r.email),
    ];
    for (const em of emailsToCheck) {
      const check = await verifyEmailDeliverable(em);
      if (!check.valid) {
        return NextResponse.json({ error: check.reason || `Invalid email: ${em}` }, { status: 400 });
      }
    }

    const ent = PLAN_ENTITLEMENTS[d.plan];
    const shiftTimings = d.shiftTimings ?? DEFAULT_SHIFT_TIMINGS;
    const opdHours = formatOpdHoursFromShifts(shiftTimings);
    const enabledSet = new Set(d.enabledModules?.length ? d.enabledModules : ent.defaultModules);

    const docHash = await bcrypt.hash(d.doctorPassword, 10);
    const recHashes = await Promise.all(
      d.receptionists.map((r) => bcrypt.hash(r.password, 10))
    );
    const adminHash = d.adminPassword ? await bcrypt.hash(d.adminPassword, 10) : null;

    const clinic = await db.$transaction(async (tx) => {
      const created = await tx.clinic.create({
        data: {
          slug: d.slug,
          name: d.name,
          plan: d.plan,
          phone: d.phone ?? '',
          address: d.address ?? '',
          tagline: d.tagline ?? '',
          logoUrl: d.logoUrl ?? '',
          brandColor: d.brandColor ?? '#0075de',
          upiId: d.upiId ?? '',
          shiftTimings: shiftTimings as unknown as Prisma.InputJsonValue,
          opdHours,
          renewsAt: new Date(Date.now() + 30 * 86_400_000),
          maxDoctors: ent.maxDoctors,
          dailyTokenCap: ent.dailyTokenCap,
        },
      });

      await tx.clinicModule.createMany({
        data: MODULE_CATALOG.map((m) => ({
          clinicId: created.id,
          moduleKey: m.key,
          enabled: enabledSet.has(m.key),
        })),
      });

      await tx.rolePermission.createMany({
        data: buildDefaultRolePermissions(created.id),
      });

      if (d.adminEmail && adminHash) {
        await tx.user.create({
          data: {
            email: d.adminEmail.toLowerCase().trim(),
            name: `${d.name} Admin`,
            passwordHash: adminHash,
            role: 'CLINIC_ADMIN',
            clinicId: created.id,
          },
        });
      }

      const docUser = await tx.user.create({
        data: {
          email: d.doctorEmail.toLowerCase().trim(),
          name: d.doctorName,
          passwordHash: docHash,
          role: 'DOCTOR',
          clinicId: created.id,
        },
      });

      await tx.doctor.create({
        data: {
          clinicId: created.id,
          userId: docUser.id,
          name: d.doctorName,
          specialty: d.doctorSpecialty ?? 'General Physician',
          consultationFee: d.doctorFee ?? 500,
          defaultMins: d.doctorDefaultMins ?? 10,
          shifts: ['Morning', 'Evening'],
        },
      });

      for (let i = 0; i < d.receptionists.length; i++) {
        const rec = d.receptionists[i];
        const recUser = await tx.user.create({
          data: {
            email: rec.email.toLowerCase().trim(),
            name: rec.name,
            passwordHash: recHashes[i],
            role: 'RECEPTIONIST',
            clinicId: created.id,
          },
        });
        if (rec.permissions?.length) {
          await tx.userPermission.createMany({
            data: rec.permissions.map((p) => ({
              userId: recUser.id,
              moduleKey: p.moduleKey,
              canRead: p.canRead,
              canCreate: p.canCreate,
              canUpdate: p.canUpdate,
              canDelete: p.canDelete,
            })),
          });
        }
      }

      await tx.auditLog.create({
        data: {
          clinicId: created.id,
          userId: admin.id,
          action: 'CLINIC_PROVISIONED',
          entityType: 'Clinic',
          entityId: created.id,
          metadata: {
            plan: d.plan,
            slug: d.slug,
            receptionistCount: d.receptionists.length,
          },
        },
      });

      return created;
    });

    const loginUrl = `${req.nextUrl.origin}/login`;
    void sendWelcomeEmail({
      to: d.doctorEmail.toLowerCase().trim(),
      recipientName: d.doctorName,
      role: 'DOCTOR',
      hospitalName: clinic.name,
      hospitalSlug: clinic.slug,
      temporaryPassword: d.doctorPassword,
      loginUrl,
      plan: clinic.plan,
      renewsAt: clinic.renewsAt,
    });
    for (const rec of d.receptionists) {
      void sendWelcomeEmail({
        to: rec.email.toLowerCase().trim(),
        recipientName: rec.name,
        role: 'RECEPTIONIST',
        hospitalName: clinic.name,
        hospitalSlug: clinic.slug,
        temporaryPassword: rec.password,
        loginUrl,
      });
    }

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
    const clinic = await db.clinic.findUnique({ where: { id: d.clinicId } });
    if (!clinic) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 });

    if (d.moduleToggle) {
      await db.clinicModule.upsert({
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
    }

    if (d.addReceptionist) {
      const emailCheck = await verifyEmailDeliverable(d.addReceptionist.email);
      if (!emailCheck.valid) {
        return NextResponse.json({ error: emailCheck.reason || 'Invalid receptionist email' }, { status: 400 });
      }
      const pwHash = await bcrypt.hash(d.addReceptionist.password, 10);
      const recUser = await db.user.create({
        data: {
          email: emailCheck.email,
          name: d.addReceptionist.name,
          passwordHash: pwHash,
          role: 'RECEPTIONIST',
          clinicId: d.clinicId,
        },
      });
      if (d.addReceptionist.permissions?.length) {
        await db.userPermission.createMany({
          data: d.addReceptionist.permissions.map((p) => ({
            userId: recUser.id,
            moduleKey: p.moduleKey,
            canRead: p.canRead,
            canCreate: p.canCreate,
            canUpdate: p.canUpdate,
            canDelete: p.canDelete,
          })),
        });
      }
      void sendWelcomeEmail({
        to: emailCheck.email,
        recipientName: d.addReceptionist.name,
        role: 'RECEPTIONIST',
        hospitalName: clinic.name,
        hospitalSlug: clinic.slug,
        temporaryPassword: d.addReceptionist.password,
        loginUrl: `${req.nextUrl.origin}/login`,
      });
    }

    if (d.updateUserPermissions) {
      const targetUser = await db.user.findFirst({
        where: { id: d.updateUserPermissions.userId, clinicId: d.clinicId },
      });
      if (!targetUser) {
        return NextResponse.json({ error: 'Staff member not found in hospital' }, { status: 404 });
      }
      for (const p of d.updateUserPermissions.permissions) {
        await db.userPermission.upsert({
          where: { userId_moduleKey: { userId: targetUser.id, moduleKey: p.moduleKey } },
          update: {
            canRead: p.canRead,
            canCreate: p.canCreate,
            canUpdate: p.canUpdate,
            canDelete: p.canDelete,
          },
          create: {
            userId: targetUser.id,
            moduleKey: p.moduleKey,
            canRead: p.canRead,
            canCreate: p.canCreate,
            canUpdate: p.canUpdate,
            canDelete: p.canDelete,
          },
        });
      }
    }

    if (d.toggleUser) {
      await db.user.updateMany({
        where: { id: d.toggleUser.userId, clinicId: d.clinicId },
        data: { isActive: d.toggleUser.isActive },
      });
    }

    if (d.resetPassword) {
      const passwordHash = await bcrypt.hash(d.resetPassword.newPassword, 10);
      const updatedUser = await db.user.updateMany({
        where: { id: d.resetPassword.userId, clinicId: d.clinicId },
        data: { passwordHash },
      });
      if (updatedUser.count === 0) {
        return NextResponse.json({ error: 'Staff user not found in this clinic' }, { status: 404 });
      }
    }

    if (d.updateUserEmail) {
      const emailCheck = await verifyEmailDeliverable(d.updateUserEmail.newEmail);
      if (!emailCheck.valid) {
        return NextResponse.json({ error: emailCheck.reason || 'Invalid email address' }, { status: 400 });
      }
      const conflict = await db.user.findUnique({ where: { email: emailCheck.email } });
      if (conflict && conflict.id !== d.updateUserEmail.userId) {
        return NextResponse.json({ error: 'This email is already assigned to another account.' }, { status: 409 });
      }
      const targetUser = await db.user.findFirst({
        where: { id: d.updateUserEmail.userId, clinicId: d.clinicId },
      });
      if (!targetUser) {
        return NextResponse.json({ error: 'Staff user not found in this clinic' }, { status: 404 });
      }
      await db.user.update({
        where: { id: targetUser.id },
        data: { email: emailCheck.email },
      });
      if (targetUser.role === 'DOCTOR' || targetUser.role === 'RECEPTIONIST' || targetUser.role === 'CLINIC_ADMIN') {
        void sendWelcomeEmail({
          to: emailCheck.email,
          recipientName: targetUser.name,
          role: targetUser.role,
          hospitalName: clinic.name,
          hospitalSlug: clinic.slug,
          loginUrl: `${req.nextUrl.origin}/login`,
          isEmailUpdate: true,
        });
      }
    }

    const updateData: Record<string, unknown> = {};
    if (d.status) updateData.status = d.status;
    if (d.plan) {
      const ent = PLAN_ENTITLEMENTS[d.plan];
      updateData.plan = d.plan;
      updateData.maxDoctors = ent.maxDoctors;
      updateData.dailyTokenCap = ent.dailyTokenCap;
    }
    if (d.extendDays) {
      const base = Math.max(clinic.renewsAt.getTime(), Date.now());
      updateData.renewsAt = new Date(base + d.extendDays * 86_400_000);
    }
    if (d.branding) {
      if (d.branding.name !== undefined) updateData.name = d.branding.name;
      if (d.branding.phone !== undefined) updateData.phone = d.branding.phone;
      if (d.branding.address !== undefined) updateData.address = d.branding.address;
      if (d.branding.tagline !== undefined) updateData.tagline = d.branding.tagline;
      if (d.branding.logoUrl !== undefined) updateData.logoUrl = d.branding.logoUrl;
      if (d.branding.brandColor !== undefined) updateData.brandColor = d.branding.brandColor;
      if (d.branding.upiId !== undefined) updateData.upiId = d.branding.upiId;
    }

    const updated =
      Object.keys(updateData).length > 0
        ? await db.clinic.update({ where: { id: d.clinicId }, data: updateData })
        : clinic;

    await db.auditLog.create({
      data: {
        clinicId: d.clinicId,
        userId: admin.id,
        action: 'CLINIC_UPDATED',
        entityType: 'Clinic',
        entityId: d.clinicId,
        metadata: {
          status: d.status,
          plan: d.plan,
          extendDays: d.extendDays,
          moduleToggle: d.moduleToggle,
        },
      },
    });

    return NextResponse.json({ clinic: updated });
  } catch (err) {
    return apiError(err);
  }
}
