import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { computeAvgMins, isClinicPaused, todayKey } from '@/lib/domain';
import { apiError } from '@/lib/http';
import { allocateTokenTx } from '@/lib/queue';

const publicBookSchema = z.object({
  slug: z.string().min(1),
  doctorId: z.string().min(1),
  patientName: z.string().min(2).max(80),
  patientPhone: z.string().regex(/^\d{10}$/, 'Enter a valid 10-digit mobile number'),
  preferredLang: z.string().optional(),
  shift: z.enum(['Morning', 'Evening']).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const slug = req.nextUrl.searchParams.get('slug') || '';
    const doctorIdParam = req.nextUrl.searchParams.get('doctorId') || '';
    const shift = req.nextUrl.searchParams.get('shift') || 'Morning';

    const clinic = await db.clinic.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        phone: true,
        opdHours: true,
        timezone: true,
        status: true,
        renewsAt: true,
        graceDays: true,
      },
    });
    if (!clinic || isClinicPaused(clinic)) {
      return NextResponse.json({ error: 'Clinic queue unavailable' }, { status: 404 });
    }

    const doctors = await db.doctor.findMany({
      where: { clinicId: clinic.id, isActive: true },
      select: { id: true, name: true, specialty: true, defaultMins: true, doctorState: true },
      orderBy: { createdAt: 'asc' },
    });

    const activeDoctor = doctors.find((d) => d.id === doctorIdParam) ?? doctors[0] ?? null;
    const dateKey = req.nextUrl.searchParams.get('dt') || todayKey(clinic.timezone);

    const tokens = activeDoctor
      ? await db.queueToken.findMany({
          where: { clinicId: clinic.id, doctorId: activeDoctor.id, dateKey, shift },
          orderBy: { tokenNumber: 'asc' },
          select: {
            tokenNumber: true,
            status: true,
            calledAt: true,
            doneAt: true,
          },
        })
      : [];

    const serving = tokens.find((t) => t.status === 'SERVING');
    const waitingCount = tokens.filter((t) => t.status === 'WAITING').length;
    const seenToday = tokens.filter((t) => t.status === 'DONE').length;
    const avgWaitMin = computeAvgMins(tokens, activeDoctor?.defaultMins ?? 10);

    // Privacy-first: only token numbers and statuses, never patient names or phones.
    return NextResponse.json({
      clinic: {
        slug: clinic.slug,
        name: clinic.name,
        phone: clinic.phone,
        opdHours: clinic.opdHours,
      },
      doctors,
      activeDoctor,
      dateKey,
      shift,
      servingToken: serving?.tokenNumber ?? null,
      waitingCount,
      seenToday,
      avgWaitMin,
      tokens: tokens.map((t) => ({ t: t.tokenNumber, s: t.status })),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = publicBookSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const clinic = await db.clinic.findUnique({
      where: { slug: parsed.data.slug },
      select: { id: true },
    });
    if (!clinic) {
      return NextResponse.json({ error: 'Clinic not found' }, { status: 404 });
    }

    const result = await allocateTokenTx({
      clinicId: clinic.id,
      doctorId: parsed.data.doctorId,
      patientName: parsed.data.patientName,
      patientPhone: parsed.data.patientPhone,
      preferredLang: parsed.data.preferredLang ?? 'en',
      shift: parsed.data.shift ?? 'Morning',
      source: 'QR',
    });

    return NextResponse.json(
      {
        tokenNumber: result.token.tokenNumber,
        dateKey: result.dateKey,
        doctorName: result.token.doctor.name,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err);
  }
}
