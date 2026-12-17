import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { computeAvgMins, isClinicPaused, isValidPaymentRef, isValidPhone10, todayKey } from '@/lib/domain';
import { emitClinicEvent } from '@/lib/events';
import { apiError } from '@/lib/http';
import { allocateTokenTx } from '@/lib/queue';
import { checkRateLimit } from '@/lib/rate-limit';
import { generateInvoicePdfById } from '@/lib/invoice-service';
import { buildBookingWhatsAppPayload, dispatchWhatsAppBookingConfirmation } from '@/lib/whatsapp';

const publicBookSchema = z.object({
  slug: z.string().min(1),
  doctorId: z.string().min(1),
  patientName: z.string().trim().min(2, 'Enter patient full name').max(80),
  patientPhone: z.string().refine(isValidPhone10, 'Enter a valid 10-digit mobile number'),
  preferredLang: z.string().optional(),
  shift: z.enum(['Morning', 'Evening']).optional(),
  paymentMethod: z.enum(['UPI', 'CARD']).default('UPI'),
  paymentRef: z.string().trim().min(4, 'Payment reference / UTR is required').max(80),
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
        tagline: true,
        address: true,
        logoUrl: true,
        brandColor: true,
        phone: true,
        upiId: true,
        opdHours: true,
        shiftTimings: true,
        timezone: true,
        status: true,
        renewsAt: true,
        graceDays: true,
        opdBookingOpen: true,
      },
    });
    if (!clinic || isClinicPaused(clinic)) {
      return NextResponse.json({ error: 'Clinic queue unavailable' }, { status: 404 });
    }

    const doctors = await db.doctor.findMany({
      where: { clinicId: clinic.id, isActive: true },
      select: {
        id: true,
        name: true,
        specialty: true,
        consultationFee: true,
        defaultMins: true,
        doctorState: true,
        shifts: true,
      },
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

    return NextResponse.json({
      clinic: {
        slug: clinic.slug,
        name: clinic.name,
        tagline: clinic.tagline,
        address: clinic.address,
        logoUrl: clinic.logoUrl,
        brandColor: clinic.brandColor,
        phone: clinic.phone,
        upiId: clinic.upiId,
        opdHours: clinic.opdHours,
        shiftTimings: clinic.shiftTimings,
        opdBookingOpen: clinic.opdBookingOpen,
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
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const rl = checkRateLimit(`pub-book:${ip}`, 15, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Too many booking attempts. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    const parsed = publicBookSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    if (!isValidPaymentRef(parsed.data.paymentMethod, parsed.data.paymentRef)) {
      return NextResponse.json(
        {
          error:
            parsed.data.paymentMethod === 'UPI'
              ? 'Enter a valid 12-digit UPI UTR or transaction reference after completing payment.'
              : 'Enter a valid card approval / last-4 reference (4-16 characters).',
        },
        { status: 400 }
      );
    }

    const clinic = await db.clinic.findUnique({
      where: { slug: parsed.data.slug },
      select: { id: true },
    });
    if (!clinic) {
      return NextResponse.json({ error: 'Clinic not found' }, { status: 404 });
    }

    const paymentRef = parsed.data.paymentRef.trim();

    const result = await allocateTokenTx({
      clinicId: clinic.id,
      doctorId: parsed.data.doctorId,
      patientName: parsed.data.patientName,
      patientPhone: parsed.data.patientPhone,
      preferredLang: parsed.data.preferredLang ?? 'en',
      shift: parsed.data.shift ?? 'Morning',
      source: 'QR',
      createInvoice: true,
      paymentMethod: parsed.data.paymentMethod,
      paymentStatus: 'PAID',
      paymentRef,
    });

    emitClinicEvent(clinic.id, 'queue_updated');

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
      paymentMethod: result.invoice?.paymentMethod ?? 'UPI',
      baseUrl: req.nextUrl.origin,
    };

    const whatsapp = buildBookingWhatsAppPayload(waInput);
    const hasAutoBridge = Boolean(process.env.WHATSAPP_WEBHOOK_URL || process.env.EVOLUTION_API_URL);
    if (hasAutoBridge) {
      void (async () => {
        try {
          let invoicePdfBase64: string | null = null;
          if (result.invoice?.id) {
            const pdf = await generateInvoicePdfById(result.invoice.id, clinic.id).catch(() => null);
            if (pdf) invoicePdfBase64 = pdf.buffer.toString('base64');
          }
          await dispatchWhatsAppBookingConfirmation({ ...waInput, invoicePdfBase64 });
        } catch (err) {
          console.error('[async-public-whatsapp]', err);
        }
      })();
    }

    return NextResponse.json(
      {
        tokenNumber: result.token.tokenNumber,
        dateKey: result.dateKey,
        shift: result.token.shift,
        doctorName: result.token.doctor.name,
        invoiceId: result.invoice?.id ?? null,
        invoiceNo: result.invoice?.invoiceNo ?? null,
        amountPaid: result.invoice?.total ?? 0,
        paymentMethod: result.invoice?.paymentMethod ?? parsed.data.paymentMethod,
        paymentRef,
        trackUrl: whatsapp.trackUrl,
        invoiceUrl: whatsapp.invoiceUrl,
        whatsappUrl: whatsapp.whatsappUrl,
        autoSent: hasAutoBridge,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err);
  }
}
