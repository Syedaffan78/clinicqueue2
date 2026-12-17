import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isClinicPaused } from '@/lib/domain';
import { apiError } from '@/lib/http';

export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get('q') || '').trim();
    const clinics = await db.clinic.findMany({
      where: {
        status: 'ACTIVE',
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { slug: { contains: q, mode: 'insensitive' } },
                { address: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { name: 'asc' },
      select: {
        slug: true,
        name: true,
        tagline: true,
        address: true,
        logoUrl: true,
        opdHours: true,
        status: true,
        renewsAt: true,
        graceDays: true,
      },
    });

    const activeClinics = clinics
      .filter((c) => !isClinicPaused(c))
      .map(({ slug, name, tagline, address, logoUrl, opdHours }) => ({
        slug,
        name,
        tagline,
        address,
        logoUrl,
        opdHours,
      }));

    return NextResponse.json({ clinics: activeClinics });
  } catch (err) {
    return apiError(err);
  }
}
