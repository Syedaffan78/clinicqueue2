import { Prisma, type InvoiceStatus, type PaymentMethod, type TokenSource } from '@prisma/client';
import { db } from '@/lib/db';
import { formatInvoiceNo, isClinicPaused, isValidPhone10, normalizePhone10, todayKey } from '@/lib/domain';

export class QueueError extends Error {
  constructor(
    message: string,
    public status: number = 400
  ) {
    super(message);
  }
}

export async function allocateTokenTx(params: {
  clinicId: string;
  doctorId: string;
  patientName: string;
  patientPhone: string;
  preferredLang?: string;
  gender?: string;
  age?: number | null;
  bloodGroup?: string;
  allergies?: string;
  notes?: string;
  shift?: string;
  source?: TokenSource;
  createInvoice?: boolean;
  paymentMethod?: PaymentMethod;
  paymentStatus?: InvoiceStatus;
  paymentRef?: string;
  discount?: number;
}) {
  const {
    clinicId,
    doctorId,
    patientName,
    patientPhone,
    preferredLang = 'en',
    gender = '',
    age = null,
    bloodGroup = '',
    allergies = '',
    notes = '',
    shift = 'Morning',
    source = 'DESK',
    createInvoice = true,
    paymentMethod = 'CASH',
    paymentStatus = 'PAID',
    paymentRef = '',
    discount = 0,
  } = params;

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        // Serialize token/MRN/invoice numbering per clinic so concurrent desks & QR bookings never collide
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`queue:${clinicId}`}))`;

        const clinic = await tx.clinic.findUnique({
      where: { id: clinicId },
      select: {
        id: true,
        slug: true,
        name: true,
        phone: true,
        address: true,
        tagline: true,
        logoUrl: true,
        brandColor: true,
        countryCode: true,
        timezone: true,
        status: true,
        renewsAt: true,
        graceDays: true,
        dailyTokenCap: true,
        opdBookingOpen: true,
        upiId: true,
      },
    });
    if (!clinic) throw new QueueError('Clinic not found', 404);
    if (isClinicPaused(clinic)) {
      throw new QueueError('Clinic subscription is paused', 402);
    }
    if ((source === 'QR' || source === 'WHATSAPP') && !clinic.opdBookingOpen) {
      throw new QueueError('OPD booking has not started yet. Please check back when the clinic opens OPD.', 403);
    }

    const cleanRef = paymentRef.trim();
    if (cleanRef && (paymentMethod === 'UPI' || paymentMethod === 'CARD')) {
      const existingRef = await tx.invoice.findFirst({
        where: { clinicId, paymentRef: cleanRef },
        select: { id: true },
      });
      if (existingRef) {
        throw new QueueError('This payment reference / UTR has already been used for another booking.', 409);
      }
    }

    const doctor = await tx.doctor.findFirst({
      where: { id: doctorId, clinicId, isActive: true },
    });
    if (!doctor) throw new QueueError('Doctor not found in clinic', 404);

    const dateKey = todayKey(clinic.timezone);

    const todayCount = await tx.queueToken.count({
      where: { clinicId, dateKey, status: { not: 'CANCELLED' } },
    });
    if (todayCount >= clinic.dailyTokenCap) {
      throw new QueueError(`Daily token cap (${clinic.dailyTokenCap}) reached`, 429);
    }

    const cleanPhone = normalizePhone10(patientPhone);
    if (!isValidPhone10(cleanPhone) && source !== 'WHATSAPP') {
      throw new QueueError('Valid 10-digit mobile number is required', 400);
    }
    const phoneKey = cleanPhone || patientPhone.replace(/\D/g, '').slice(-12);
    let patient = await tx.patient.findUnique({
      where: { clinicId_phone: { clinicId, phone: phoneKey } },
    });
    if (!patient) {
      const patientCount = await tx.patient.count({ where: { clinicId } });
      const mrn = `MRN-${String(patientCount + 1).padStart(5, '0')}`;
      patient = await tx.patient.create({
        data: {
          clinicId,
          mrn,
          name: patientName.trim().slice(0, 80),
          phone: phoneKey,
          preferredLang,
          gender,
          age,
          bloodGroup,
          allergies,
        },
      });
    } else if (
      (patientName.trim() && patientName.trim() !== patient.name) ||
      gender ||
      age !== null ||
      bloodGroup ||
      allergies
    ) {
      patient = await tx.patient.update({
        where: { id: patient.id },
        data: {
          ...(patientName.trim() ? { name: patientName.trim().slice(0, 80) } : {}),
          ...(gender ? { gender } : {}),
          ...(age !== null ? { age } : {}),
          ...(bloodGroup ? { bloodGroup } : {}),
          ...(allergies ? { allergies } : {}),
        },
      });
    }

    const lastToken = await tx.queueToken.findFirst({
      where: { clinicId, doctorId, dateKey, shift },
      orderBy: { tokenNumber: 'desc' },
      select: { tokenNumber: true },
    });
    const nextNumber = (lastToken?.tokenNumber ?? 0) + 1;

    const token = await tx.queueToken.create({
      data: {
        clinicId,
        doctorId,
        patientId: patient.id,
        dateKey,
        shift,
        tokenNumber: nextNumber,
        status: 'WAITING',
        source,
        notes: notes.slice(0, 200),
      },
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
        doctor: { select: { id: true, name: true, specialty: true, consultationFee: true } },
      },
    });

    let invoice = null;
    if (createInvoice) {
      const fee = Math.max(0, doctor.consultationFee || 500);
      const safeDiscount = Math.min(fee, Math.max(0, discount));
      const total = fee - safeDiscount;
      const baseNo = formatInvoiceNo(clinic.name, dateKey, patient.mrn, 1);
      const sameDayCount = await tx.invoice.count({
        where: { clinicId, invoiceNo: { startsWith: baseNo } },
      });
      const invoiceNo = formatInvoiceNo(clinic.name, dateKey, patient.mrn, sameDayCount + 1);

      invoice = await tx.invoice.create({
        data: {
          clinicId,
          patientId: patient.id,
          queueTokenId: token.id,
          invoiceNo,
          items: [
            {
              label: `OPD Consultation — ${doctor.name} (${shift})`,
              qty: 1,
              rate: fee,
            },
          ],
          subtotal: fee,
          discount: safeDiscount,
          total,
          status: paymentStatus,
          paymentMethod: paymentStatus === 'PAID' ? paymentMethod : null,
          paymentRef,
          source,
          paidAt: paymentStatus === 'PAID' ? new Date() : null,
        },
      });
    }

    return { token, invoice, clinic, dateKey };
      });
    } catch (err) {
      const isUniqueCollision =
        err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
      if (isUniqueCollision && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }
  throw new QueueError('Unable to allocate token due to concurrent traffic. Please retry.', 409);
}
