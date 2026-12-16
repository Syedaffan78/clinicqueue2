import type { ModuleKey, UserRole } from '@prisma/client';
import { auth, type SessionUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { isClinicPaused, type PermissionAction } from '@/lib/domain';

export class AuthError extends Error {
  constructor(
    message: string,
    public status: number = 401
  ) {
    super(message);
  }
}

export async function requireSession(): Promise<SessionUser> {
  const session = await auth();
  const user = session?.user as unknown as SessionUser | undefined;
  if (!user?.id) throw new AuthError('Unauthorized', 401);
  return user;
}

export async function requireSuperAdmin(): Promise<SessionUser> {
  const user = await requireSession();
  if (user.role !== 'SUPER_ADMIN') {
    throw new AuthError('Super Admin access required', 403);
  }
  return user;
}

export async function requireTenantSession(
  moduleKey?: ModuleKey,
  action: PermissionAction = 'canRead'
): Promise<{ user: SessionUser; clinicId: string }> {
  const user = await requireSession();
  if (user.role === 'SUPER_ADMIN' || !user.clinicId) {
    throw new AuthError('Tenant hospital session required', 403);
  }

  const clinic = await db.clinic.findUnique({
    where: { id: user.clinicId },
    select: { id: true, status: true, renewsAt: true, graceDays: true },
  });
  if (!clinic) throw new AuthError('Clinic not found', 404);
  if (isClinicPaused(clinic)) {
    throw new AuthError('Subscription paused or grace period expired', 402);
  }

  if (moduleKey) {
    const mod = await db.clinicModule.findUnique({
      where: { clinicId_moduleKey: { clinicId: clinic.id, moduleKey } },
    });
    if (!mod || !mod.enabled) {
      throw new AuthError(`Module ${moduleKey} is not enabled for this clinic`, 403);
    }

    if (user.role !== 'CLINIC_ADMIN') {
      const userPerm = await db.userPermission.findUnique({
        where: { userId_moduleKey: { userId: user.id, moduleKey } },
      });
      if (userPerm) {
        if (!userPerm[action]) {
          throw new AuthError(`User lacks ${action} on ${moduleKey}`, 403);
        }
      } else {
        const perm = await db.rolePermission.findUnique({
          where: {
            clinicId_role_moduleKey: {
              clinicId: clinic.id,
              role: user.role as UserRole,
              moduleKey,
            },
          },
        });
        if (!perm || !perm[action]) {
          throw new AuthError(`Role ${user.role} lacks ${action} on ${moduleKey}`, 403);
        }
      }
    }
  }

  return { user, clinicId: clinic.id };
}

export async function getEffectivePermissions(clinicId: string, role: UserRole, userId?: string) {
  const modules = await db.clinicModule.findMany({ where: { clinicId } });
  const rolePerms = await db.rolePermission.findMany({ where: { clinicId, role } });
  const rolePermMap = new Map(rolePerms.map((p) => [p.moduleKey, p]));

  const userPerms = userId
    ? await db.userPermission.findMany({ where: { userId } })
    : [];
  const userPermMap = new Map(userPerms.map((p) => [p.moduleKey, p]));

  return modules
    .filter((m) => m.enabled)
    .map((m) => {
      const p = userPermMap.get(m.moduleKey) ?? rolePermMap.get(m.moduleKey);
      return {
        moduleKey: m.moduleKey,
        canRead: role === 'CLINIC_ADMIN' ? true : Boolean(p?.canRead),
        canCreate: role === 'CLINIC_ADMIN' ? true : Boolean(p?.canCreate),
        canUpdate: role === 'CLINIC_ADMIN' ? true : Boolean(p?.canUpdate),
        canDelete: role === 'CLINIC_ADMIN' ? true : Boolean(p?.canDelete),
      };
    });
}
