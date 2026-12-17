import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { isClinicPaused, isValidPhone10 } from '@/lib/domain';
import { apiError } from '@/lib/http';
import { getSettledBookingByTokenId } from '@/lib/payment-intent';
import { checkRateLimit } from '@/lib/rate-limit';

const createIntentSchema = z.object({
  idempotencyKey: z.string().min(8).max(80),
  slug: z.string().min(1),
  doctorId: z.string().min(1),
  patientName: z.string().trim().min(2).max(80),
  patientPhone: z.string().refine(isValidPhone10, 'Enter a valid 10-digit mobile number'),
  shift: z.enum(['Morning', 'Evening']).default('Morning'),
  paymentMethod: z.enum(['UPI', 'CARD']).default('UPI'),
});

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id') || '';
    if (!id) {
      return NextResponse.json({ error: 'Payment intent id is required' }, { status: 400 });
    }

    const intent = await db.paymentIntent.findUnique({ where: { id } });
    if (!intent) {
      return NextResponse.json({ error: 'Payment session not found' }, { status: 404 });
    }

    if (intent.status === 'CONFIRMED' && intent.queueTokenId) {
      const booking = await getSettledBookingByTokenId(intent.queueTokenId, req.nextUrl.origin);
      return NextResponse.json({
        intent: {
          id: intent.id,
          status: intent.status,
          providerRef: intent.providerRef,
          utr: intent.utr,
        },
        booking,
      });
    }

    return NextResponse.json({
      intent: {
        id: intent.id,
        status: intent.status,
        providerRef: intent.providerRef,
        utr: intent.utr,
        expiresAt: intent.expiresAt,
      },
      booking: null,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const rl = checkRateLimit(`pay-intent:${ip}`, 20, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many checkout requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    const parsed = createIntentSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const d = parsed.data;

    // Idempotency check: return existing intent if same idempotencyKey is retried
    const existing = await db.paymentIntent.findUnique({
      where: { idempotencyKey: d.idempotencyKey },
    });
    if (existing) {
      const booking =
        existing.status === 'CONFIRMED' && existing.queueTokenId
          ? await getSettledBookingByTokenId(existing.queueTokenId, req.nextUrl.origin)
          : null;
      return NextResponse.json({ intent: existing, booking }, { status: 200 });
    }

    const clinic = await db.clinic.findUnique({
      where: { slug: d.slug },
      select: { id: true, name: true, status: true, renewsAt: true, graceDays: true, opdBookingOpen: true, upiId: true },
    });
    if (!clinic || isClinicPaused(clinic)) {
      return NextResponse.json({ error: 'Clinic queue unavailable' }, { status: 404 });
    }
    if (!clinic.opdBookingOpen) {
      return NextResponse.json(
        { error: 'OPD booking has not started yet. Please check back when the clinic opens OPD.' },
        { status: 403 }
      );
    }

    const doctor = await db.doctor.findFirst({
      where: { id: d.doctorId, clinicId: clinic.id, isActive: true },
      select: { id: true, consultationFee: true },
    });
    if (!doctor) {
      return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });
    }

    const providerRef = `QF${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const intent = await db.paymentIntent.create({
      data: {
        idempotencyKey: d.idempotencyKey,
        clinicId: clinic.id,
        doctorId: doctor.id,
        patientName: d.patientName,
        patientPhone: d.patientPhone,
        shift: d.shift,
        amount: Math.max(0, doctor.consultationFee || 500),
        paymentMethod: d.paymentMethod,
        status: 'PENDING',
        providerRef,
        expiresAt: new Date(Date.now() + 15 * 60_000),
      },
    });

    return NextResponse.json({ intent, booking: null }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
