import { db } from '@/lib/db';
import { emitClinicEvent } from '@/lib/events';
import { generateInvoicePdfById } from '@/lib/invoice-service';
import { allocateTokenTx, QueueError } from '@/lib/queue';
import { buildBookingWhatsAppPayload, dispatchWhatsAppBookingConfirmation } from '@/lib/whatsapp';

export interface SettledBookingPayload {
  tokenNumber: number;
  dateKey: string;
  shift: string;
  doctorName: string;
  invoiceId: string | null;
  invoiceNo: string | null;
  amountPaid: number;
  paymentMethod: string;
  paymentRef: string;
  trackUrl: string;
  invoiceUrl: string | null;
  whatsappUrl: string;
  autoSent: boolean;
}

export async function getSettledBookingByTokenId(
  queueTokenId: string,
  baseUrl: string
): Promise<SettledBookingPayload | null> {
  const token = await db.queueToken.findUnique({
    where: { id: queueTokenId },
    include: {
      clinic: true,
      doctor: true,
      patient: true,
      invoice: true,
    },
  });
  if (!token) return null;

  const whatsapp = buildBookingWhatsAppPayload({
    clinicName: token.clinic.name,
    clinicSlug: token.clinic.slug,
    countryCode: token.clinic.countryCode,
    patientName: token.patient.name,
    patientPhone: token.patient.phone,
    doctorName: token.doctor.name,
    tokenNumber: token.tokenNumber,
    shift: token.shift,
    dateKey: token.dateKey,
    invoiceId: token.invoice?.id,
    invoiceNo: token.invoice?.invoiceNo,
    amountPaid: token.invoice?.total ?? 0,
    paymentMethod: token.invoice?.paymentMethod ?? 'UPI',
    baseUrl,
  });

  const hasAutoBridge = Boolean(process.env.WHATSAPP_WEBHOOK_URL || process.env.EVOLUTION_API_URL);
  return {
    tokenNumber: token.tokenNumber,
    dateKey: token.dateKey,
    shift: token.shift,
    doctorName: token.doctor.name,
    invoiceId: token.invoice?.id ?? null,
    invoiceNo: token.invoice?.invoiceNo ?? null,
    amountPaid: token.invoice?.total ?? 0,
    paymentMethod: token.invoice?.paymentMethod ?? 'UPI',
    paymentRef: token.invoice?.paymentRef ?? '',
    trackUrl: whatsapp.trackUrl,
    invoiceUrl: whatsapp.invoiceUrl,
    whatsappUrl: whatsapp.whatsappUrl,
    autoSent: hasAutoBridge,
  };
}

/**
 * Idempotently settles a PaymentIntent and issues at most ONE QueueToken + Invoice.
 */
export async function settlePaymentIntentIdempotent(params: {
  intentId: string;
  utr: string;
  baseUrl: string;
}): Promise<{ alreadySettled: boolean; booking: SettledBookingPayload }> {
  const { intentId, utr, baseUrl } = params;
  const cleanUtr = utr.trim();

  const existing = await db.paymentIntent.findUnique({ where: { id: intentId } });
  if (!existing) throw new QueueError('Payment session not found', 404);

  if (existing.status === 'CONFIRMED' && existing.queueTokenId) {
    const booking = await getSettledBookingByTokenId(existing.queueTokenId, baseUrl);
    if (booking) return { alreadySettled: true, booking };
  }

  // Acquire advisory lock per intent so concurrent webhook + manual confirm cannot double-issue
  const locked = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`intent:${intentId}`}))`;
    const fresh = await tx.paymentIntent.findUnique({ where: { id: intentId } });
    if (!fresh) throw new QueueError('Payment session not found', 404);
    if (fresh.status === 'CONFIRMED' && fresh.queueTokenId) {
      return { alreadySettled: true as const, intent: fresh };
    }
    if (fresh.status === 'EXPIRED' || fresh.expiresAt.getTime() < Date.now()) {
      await tx.paymentIntent.update({ where: { id: fresh.id }, data: { status: 'EXPIRED' } });
      throw new QueueError('Payment session expired. Please start a new booking.', 410);
    }
    return { alreadySettled: false as const, intent: fresh };
  });

  if (locked.alreadySettled && locked.intent.queueTokenId) {
    const booking = await getSettledBookingByTokenId(locked.intent.queueTokenId, baseUrl);
    if (booking) return { alreadySettled: true, booking };
  }

  const intent = locked.intent;
  const result = await allocateTokenTx({
    clinicId: intent.clinicId,
    doctorId: intent.doctorId,
    patientName: intent.patientName,
    patientPhone: intent.patientPhone,
    shift: intent.shift,
    source: 'QR',
    createInvoice: true,
    paymentMethod: intent.paymentMethod,
    paymentStatus: 'PAID',
    paymentRef: cleanUtr || intent.providerRef,
  });

  await db.paymentIntent.update({
    where: { id: intent.id },
    data: {
      status: 'CONFIRMED',
      utr: cleanUtr || intent.providerRef,
      queueTokenId: result.token.id,
      confirmedAt: new Date(),
    },
  });

  emitClinicEvent(intent.clinicId, 'queue_updated');
  emitClinicEvent(intent.clinicId, 'payment_confirmed');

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
    paymentMethod: result.invoice?.paymentMethod ?? intent.paymentMethod,
    baseUrl,
  };

  const whatsapp = buildBookingWhatsAppPayload(waInput);
  const hasAutoBridge = Boolean(process.env.WHATSAPP_WEBHOOK_URL || process.env.EVOLUTION_API_URL);
  if (hasAutoBridge) {
    void (async () => {
      try {
        let invoicePdfBase64: string | null = null;
        if (result.invoice?.id) {
          const pdf = await generateInvoicePdfById(result.invoice.id, intent.clinicId).catch(() => null);
          if (pdf) invoicePdfBase64 = pdf.buffer.toString('base64');
        }
        await dispatchWhatsAppBookingConfirmation({ ...waInput, invoicePdfBase64 });
      } catch (err) {
        console.error('[async-intent-whatsapp]', err);
      }
    })();
  }

  return {
    alreadySettled: false,
    booking: {
      tokenNumber: result.token.tokenNumber,
      dateKey: result.dateKey,
      shift: result.token.shift,
      doctorName: result.token.doctor.name,
      invoiceId: result.invoice?.id ?? null,
      invoiceNo: result.invoice?.invoiceNo ?? null,
      amountPaid: result.invoice?.total ?? 0,
      paymentMethod: result.invoice?.paymentMethod ?? intent.paymentMethod,
      paymentRef: cleanUtr || intent.providerRef,
      trackUrl: whatsapp.trackUrl,
      invoiceUrl: whatsapp.invoiceUrl,
      whatsappUrl: whatsapp.whatsappUrl,
      autoSent: hasAutoBridge,
    },
  };
}
