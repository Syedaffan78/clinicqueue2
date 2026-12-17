import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getEffectivePermissions, requireSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

export async function GET() {
  try {
    const user = await requireSession();

    if (user.role === 'SUPER_ADMIN' || !user.clinicId) {
      return NextResponse.json({
        user,
        clinic: null,
        permissions: [],
      });
    }

    const [clinic, permissions] = await Promise.all([
      db.clinic.findUnique({
        where: { id: user.clinicId },
        select: {
          id: true,
          slug: true,
          name: true,
          tagline: true,
          address: true,
          logoUrl: true,
          brandColor: true,
          plan: true,
          status: true,
          renewsAt: true,
          graceDays: true,
          upiId: true,
          countryCode: true,
          phone: true,
          opdHours: true,
          shiftTimings: true,
          timezone: true,
          maxDoctors: true,
          dailyTokenCap: true,
          opdBookingOpen: true,
        },
      }),
      getEffectivePermissions(user.clinicId, user.role, user.id),
    ]);

    return NextResponse.json({ user, clinic, permissions });
  } catch (err) {
    return apiError(err);
  }
}
