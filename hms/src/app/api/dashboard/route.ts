import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { todayKey } from '@/lib/domain';
import { getEffectivePermissions, requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

export async function GET() {
  try {
    const { user, clinicId } = await requireTenantSession();
    const clinic = await db.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: {
        id: true,
        name: true,
        slug: true,
        plan: true,
        timezone: true,
        logoUrl: true,
        brandColor: true,
        opdHours: true,
      },
    });
    const dateKey = todayKey(clinic.timezone);

    const [permissions, waitingCount, servingCount, doneCount, unpaidCount, revenueAgg, activeDoctors, recentLogs] =
      await Promise.all([
        getEffectivePermissions(clinicId, user.role, user.id),
        db.queueToken.count({ where: { clinicId, dateKey, status: 'WAITING' } }),
        db.queueToken.count({ where: { clinicId, dateKey, status: 'SERVING' } }),
        db.queueToken.count({ where: { clinicId, dateKey, status: 'DONE' } }),
        db.invoice.count({ where: { clinicId, status: { not: 'PAID' } } }),
        db.invoice.aggregate({
          where: { clinicId, status: 'PAID' },
          _sum: { total: true },
        }),
        db.doctor.count({ where: { clinicId, isActive: true } }),
        user.role === 'CLINIC_ADMIN'
          ? db.auditLog.findMany({
              where: { clinicId },
              orderBy: { createdAt: 'desc' },
              take: 5,
              select: { id: true, action: true, entityType: true, createdAt: true },
            })
          : Promise.resolve([]),
      ]);

    const roleMetrics: Record<
      string,
      Array<{ label: string; value: string | number; href: string }>
    > = {
      CLINIC_ADMIN: [
        { label: 'Today Tokens', value: waitingCount + servingCount + doneCount, href: '/app/desk' },
        { label: 'Active Doctors', value: activeDoctors, href: '/app/settings' },
        { label: 'Collected Revenue', value: `₹${revenueAgg._sum.total ?? 0}`, href: '/app/billing' },
        { label: 'Pending Bills', value: unpaidCount, href: '/app/billing' },
      ],
      RECEPTIONIST: [
        { label: 'Waiting', value: waitingCount, href: '/app/desk' },
        { label: 'Serving Now', value: servingCount, href: '/app/desk' },
        { label: 'Completed Today', value: doneCount, href: '/app/desk' },
        { label: 'Unpaid Bills', value: unpaidCount, href: '/app/billing' },
      ],
      DOCTOR: [
        { label: 'Patients Waiting', value: waitingCount, href: '/app/doctor' },
        { label: 'Now Serving', value: servingCount, href: '/app/doctor' },
        { label: 'Consultations Done', value: doneCount, href: '/app/doctor' },
      ],
    };

    return NextResponse.json({
      user: { name: user.name, role: user.role },
      clinic,
      dateKey,
      metrics: roleMetrics[user.role] ?? roleMetrics.RECEPTIONIST,
      permissions,
      recentLogs,
    });
  } catch (err) {
    return apiError(err);
  }
}
