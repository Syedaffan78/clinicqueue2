import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { InvoiceStatus, PaymentMethod } from '@prisma/client';
import { db } from '@/lib/db';
import { computeAvgMins, todayKey } from '@/lib/domain';
import { emitClinicEvent } from '@/lib/events';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';
import { allocateTokenTx } from '@/lib/queue';
import { generateInvoicePdfById } from '@/lib/invoice-service';
import { buildBookingWhatsAppPayload, dispatchWhatsAppBookingConfirmation } from '@/lib/whatsapp';

const createTokenSchema = z.object({
  doctorId: z.string().min(1),
  patientName: z.string().min(1).max(80),
  patientPhone: z.string().regex(/^\d{10}$/, 'Enter a valid 10-digit mobile number'),
  preferredLang: z.string().optional(),
  gender: z.string().max(20).optional(),
  age: z.number().int().min(0).max(120).nullable().optional(),
  bloodGroup: z.string().max(10).optional(),
  allergies: z.string().max(200).optional(),
  notes: z.string().max(200).optional(),
  shift: z.enum(['Morning', 'Evening']).optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
  paymentStatus: z.nativeEnum(InvoiceStatus).optional(),
  discount: z.number().int().min(0).optional(),
});

const patchQueueSchema = z.object({
  action: z.enum(['CALL_NEXT', 'MARK_DONE', 'SKIP', 'CANCEL', 'RECALL', 'DOCTOR_STATE', 'TOGGLE_OPD_BOOKING']),
  tokenId: z.string().optional(),
  doctorId: z.string().optional(),
  shift: z.enum(['Morning', 'Evening']).optional(),
  doctorState: z.enum(['in', 'break', 'paused', 'away', 'out']).optional(),
  opdBookingOpen: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('OPD_QUEUE', 'canRead');
    const doctorId = req.nextUrl.searchParams.get('doctorId') || undefined;
    const shift = req.nextUrl.searchParams.get('shift') || 'Morning';

    const clinic = await db.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: {
        id: true,
        slug: true,
        name: true,
        tagline: true,
        address: true,
        logoUrl: true,
        brandColor: true,
        upiId: true,
        opdHours: true,
        shiftTimings: true,
        timezone: true,
        countryCode: true,
        dailyTokenCap: true,
      },
    });
    const dateKey = todayKey(clinic.timezone);

    const [doctors, tokens] = await Promise.all([
      db.doctor.findMany({ where: { clinicId, isActive: true }, orderBy: { createdAt: 'asc' } }),
      db.queueToken.findMany({
        where: { clinicId, dateKey, shift, ...(doctorId ? { doctorId } : {}) },
        orderBy: { tokenNumber: 'asc' },
        include: {
          patient: {
            select: {
              id: true,
              mrn: true,
              name: true,
              phone: true,
              preferredLang: true,
              gender: true,
              age: true,
            },
          },
          doctor: {
            select: { id: true, name: true, specialty: true, defaultMins: true, consultationFee: true },
          },
          invoice: {
            select: {
              id: true,
              invoiceNo: true,
              status: true,
              paymentMethod: true,
              total: true,
              source: true,
            },
          },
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

    const d = parsed.data;
    const result = await allocateTokenTx({
      clinicId,
      doctorId: d.doctorId,
      patientName: d.patientName,
      patientPhone: d.patientPhone,
      preferredLang: d.preferredLang,
      gender: d.gender,
      age: d.age ?? null,
      bloodGroup: d.bloodGroup,
      allergies: d.allergies,
      notes: d.notes,
      shift: d.shift,
      source: 'DESK',
      createInvoice: true,
      paymentMethod: d.paymentMethod ?? 'CASH',
      paymentStatus: d.paymentStatus ?? 'PAID',
      discount: d.discount ?? 0,
    });

    emitClinicEvent(clinicId, 'queue_updated');

    const waInput = {
      clinicName: result.clinic.name,
      clinicSlug: result.clinic.slug,
      countryCode: result.clinic.countryCode,
      patientName: result.token.patient.name,
      patientPhone: result.token.patient.phone,
      doctorName: result.token.doctor.name,
      tokenNumber: result.token.tokenNumber,
      shift: result.token.shift,
      dateKey: result.dateKey,
      invoiceId: result.invoice?.id,
      invoiceNo: result.invoice?.invoiceNo,
      amountPaid: result.invoice?.total,
      paymentMethod: result.invoice?.paymentMethod ?? result.invoice?.status,
      baseUrl: req.nextUrl.origin,
    };

    const payload = buildBookingWhatsAppPayload(waInput);
    const hasAutoBridge = Boolean(process.env.WHATSAPP_WEBHOOK_URL || process.env.EVOLUTION_API_URL);

    if (hasAutoBridge) {
      void (async () => {
        try {
          let invoicePdfBase64: string | null = null;
          if (result.invoice?.id) {
            const pdf = await generateInvoicePdfById(result.invoice.id, clinicId).catch(() => null);
            if (pdf) invoicePdfBase64 = pdf.buffer.toString('base64');
          }
          await dispatchWhatsAppBookingConfirmation({ ...waInput, invoicePdfBase64 });
        } catch (err) {
          console.error('[async-whatsapp-dispatch]', err);
        }
      })();
    }

    return NextResponse.json(
      { ...result, whatsapp: { ...payload, autoSent: hasAutoBridge } },
      { status: 201 }
    );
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

    if (d.action === 'TOGGLE_OPD_BOOKING' && typeof d.opdBookingOpen === 'boolean') {
      const updated = await db.clinic.update({
        where: { id: clinicId },
        data: { opdBookingOpen: d.opdBookingOpen },
        select: { id: true, opdBookingOpen: true },
      });
      emitClinicEvent(clinicId, 'opd_status_changed');
      return NextResponse.json({ clinic: updated });
    }

    if (d.action === 'DOCTOR_STATE' && d.doctorId && d.doctorState) {
      const updated = await db.doctor.updateMany({
        where: { id: d.doctorId, clinicId },
        data: { doctorState: d.doctorState },
      });
      emitClinicEvent(clinicId, 'opd_status_changed');
      return NextResponse.json({ updated });
    }

    if (d.action === 'CALL_NEXT' && d.doctorId) {
      const shift = d.shift ?? 'Morning';
      const result = await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`call:${clinicId}:${d.doctorId}:${dateKey}:${shift}`}))`;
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
      emitClinicEvent(clinicId, 'queue_updated');
      return NextResponse.json({ serving: result });
    }

    if (d.action === 'MARK_DONE' && d.tokenId) {
      const updated = await db.queueToken.updateMany({
        where: { id: d.tokenId, clinicId },
        data: { status: 'DONE', doneAt: new Date() },
      });
      emitClinicEvent(clinicId, 'queue_updated');
      return NextResponse.json({ updated });
    }

    if (d.action === 'SKIP' && d.tokenId) {
      const updated = await db.queueToken.updateMany({
        where: { id: d.tokenId, clinicId },
        data: { status: 'SKIPPED' },
      });
      emitClinicEvent(clinicId, 'queue_updated');
      return NextResponse.json({ updated });
    }

    if (d.action === 'RECALL' && d.tokenId) {
      const updated = await db.queueToken.updateMany({
        where: { id: d.tokenId, clinicId },
        data: { status: 'WAITING' },
      });
      emitClinicEvent(clinicId, 'queue_updated');
      return NextResponse.json({ updated });
    }

    if (d.action === 'CANCEL' && d.tokenId) {
      const updated = await db.queueToken.updateMany({
        where: { id: d.tokenId, clinicId },
        data: { status: 'CANCELLED' },
      });
      emitClinicEvent(clinicId, 'queue_updated');
      return NextResponse.json({ updated });
    }

    return NextResponse.json({ error: 'Invalid queue action' }, { status: 400 });
  } catch (err) {
    return apiError(err);
  }
}
