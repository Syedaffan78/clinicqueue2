import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { computeAvgMins, todayKey } from '@/lib/domain';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';
import { allocateTokenTx } from '@/lib/queue';

const createTokenSchema = z.object({
  doctorId: z.string().min(1),
  patientName: z.string().min(1).max(80),
  patientPhone: z.string().regex(/^\d{10}$/, 'Enter a valid 10-digit mobile number'),
  preferredLang: z.string().optional(),
  shift: z.enum(['Morning', 'Evening']).optional(),
});

const patchQueueSchema = z.object({
  action: z.enum(['CALL_NEXT', 'MARK_DONE', 'SKIP', 'CANCEL', 'DOCTOR_STATE']),
  tokenId: z.string().optional(),
  doctorId: z.string().optional(),
  shift: z.enum(['Morning', 'Evening']).optional(),
  doctorState: z.enum(['in', 'away']).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('OPD_QUEUE', 'canRead');
    const doctorId = req.nextUrl.searchParams.get('doctorId') || undefined;
    const shift = req.nextUrl.searchParams.get('shift') || 'Morning';

    const clinic = await db.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: { id: true, slug: true, name: true, timezone: true, countryCode: true, dailyTokenCap: true },
    });
    const dateKey = todayKey(clinic.timezone);

    const [doctors, tokens] = await Promise.all([
      db.doctor.findMany({ where: { clinicId, isActive: true }, orderBy: { createdAt: 'asc' } }),
      db.queueToken.findMany({
        where: { clinicId, dateKey, shift, ...(doctorId ? { doctorId } : {}) },
        orderBy: { tokenNumber: 'asc' },
        include: {
          patient: { select: { id: true, mrn: true, name: true, phone: true, preferredLang: true } },
          doctor: { select: { id: true, name: true, specialty: true, defaultMins: true } },
        },
      }),
    ]);

    const avgMins = computeAvgMins(tokens, doctors[0]?.defaultMins ?? 10);

    return NextResponse.json({ clinic, dateKey, shift, avgMins, doctors, tokens });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('OPD_QUEUE', 'canCreate');
    const parsed = createTokenSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const result = await allocateTokenTx({
      clinicId,
      ...parsed.data,
      source: 'DESK',
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('OPD_QUEUE', 'canUpdate');
    const parsed = patchQueueSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const d = parsed.data;
    const clinic = await db.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: { timezone: true },
    });
    const dateKey = todayKey(clinic.timezone);

    if (d.action === 'DOCTOR_STATE' && d.doctorId && d.doctorState) {
      const updated = await db.doctor.updateMany({
        where: { id: d.doctorId, clinicId },
        data: { doctorState: d.doctorState },
      });
      return NextResponse.json({ updated });
    }

    if (d.action === 'CALL_NEXT' && d.doctorId) {
      const shift = d.shift ?? 'Morning';
      const result = await db.$transaction(async (tx) => {
        await tx.queueToken.updateMany({
          where: { clinicId, doctorId: d.doctorId, dateKey, shift, status: 'SERVING' },
          data: { status: 'DONE', doneAt: new Date() },
        });
        const next = await tx.queueToken.findFirst({
          where: { clinicId, doctorId: d.doctorId, dateKey, shift, status: 'WAITING' },
          orderBy: { tokenNumber: 'asc' },
        });
        if (!next) return null;
        return tx.queueToken.update({
          where: { id: next.id },
          data: { status: 'SERVING', calledAt: new Date() },
          include: { patient: true, doctor: true },
        });
      });
      return NextResponse.json({ serving: result });
    }

    if (d.tokenId) {
      const statusMap = {
        MARK_DONE: 'DONE',
        SKIP: 'SKIPPED',
        CANCEL: 'CANCELLED',
      } as const;
      const nextStatus = statusMap[d.action as keyof typeof statusMap];
      if (!nextStatus) {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }
      const updated = await db.queueToken.updateMany({
        where: { id: d.tokenId, clinicId },
        data: {
          status: nextStatus,
          ...(nextStatus === 'DONE' ? { doneAt: new Date() } : {}),
        },
      });
      return NextResponse.json({ updated });
    }

    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  } catch (err) {
    return apiError(err);
  }
}
