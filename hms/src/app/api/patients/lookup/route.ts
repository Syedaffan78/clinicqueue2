import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isValidPhone10, normalizePhone10 } from '@/lib/domain';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

export async function GET(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('PATIENT_MASTER', 'canRead');
    const rawPhone = req.nextUrl.searchParams.get('phone') || '';
    const phone = normalizePhone10(rawPhone);

    if (!isValidPhone10(phone)) {
      return NextResponse.json({ found: false, valid: false });
    }

    const patient = await db.patient.findUnique({
      where: { clinicId_phone: { clinicId, phone } },
      select: {
        id: true,
        mrn: true,
        name: true,
        phone: true,
        gender: true,
        age: true,
        bloodGroup: true,
        allergies: true,
        preferredLang: true,
        _count: { select: { encounters: true, queueTokens: true } },
        encounters: {
          orderBy: { createdAt: 'desc' },
          take: 2,
          select: { diagnosis: true, createdAt: true },
        },
      },
    });

    if (!patient) {
      return NextResponse.json({ found: false, valid: true, phone });
    }

    return NextResponse.json({ found: true, valid: true, patient });
  } catch (err) {
    return apiError(err);
  }
}
