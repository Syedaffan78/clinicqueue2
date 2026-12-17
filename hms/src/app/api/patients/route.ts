import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

const createPatientSchema = z.object({
  name: z.string().min(1).max(80),
  phone: z.string().min(6).max(20),
  gender: z.string().optional(),
  age: z.number().int().min(0).max(130).optional(),
  bloodGroup: z.string().optional(),
  allergies: z.string().optional(),
  preferredLang: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('PATIENT_MASTER', 'canRead');
    const q = (req.nextUrl.searchParams.get('q') || '').trim();

    const patients = await db.patient.findMany({
      where: {
        clinicId,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { phone: { contains: q } },
                { mrn: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 25,
      include: {
        _count: { select: { queueTokens: true, invoices: true } },
      },
    });

    return NextResponse.json({ patients });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('PATIENT_MASTER', 'canCreate');
    const parsed = createPatientSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;
    const cleanPhone = d.phone.replace(/\D/g, '').slice(-12);

    const count = await db.patient.count({ where: { clinicId } });
    const mrn = `MRN-${String(count + 1).padStart(5, '0')}`;

    const patient = await db.patient.upsert({
      where: { clinicId_phone: { clinicId, phone: cleanPhone } },
      update: {
        name: d.name,
        gender: d.gender ?? undefined,
        age: d.age ?? undefined,
        bloodGroup: d.bloodGroup ?? undefined,
        allergies: d.allergies ?? undefined,
        preferredLang: d.preferredLang ?? undefined,
      },
      create: {
        clinicId,
        mrn,
        name: d.name,
        phone: cleanPhone,
        gender: d.gender ?? '',
        age: d.age,
        bloodGroup: d.bloodGroup ?? '',
        allergies: d.allergies ?? '',
        preferredLang: d.preferredLang ?? 'en',
      },
    });

    return NextResponse.json({ patient }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('PATIENT_MASTER', 'canDelete');
    const id = req.nextUrl.searchParams.get('id') || '';
    if (!id) {
      return NextResponse.json({ error: 'Patient id is required' }, { status: 400 });
    }
    const deleted = await db.patient.deleteMany({
      where: { id, clinicId },
    });
    if (deleted.count === 0) {
      return NextResponse.json({ error: 'Patient not found' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
