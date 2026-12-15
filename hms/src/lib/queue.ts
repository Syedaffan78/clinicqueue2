import type { TokenSource } from '@prisma/client';
import { db } from '@/lib/db';
import { isClinicPaused, isValidPhone10, normalizePhone10, todayKey } from '@/lib/domain';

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
  shift?: string;
  source?: TokenSource;
}) {
  const {
    clinicId,
    doctorId,
    patientName,
    patientPhone,
    preferredLang = 'en',
    shift = 'Morning',
    source = 'DESK',
  } = params;

  return db.$transaction(async (tx) => {
    const clinic = await tx.clinic.findUnique({
      where: { id: clinicId },
      select: {
        id: true,
        name: true,
        timezone: true,
        status: true,
        renewsAt: true,
        graceDays: true,
        dailyTokenCap: true,
        upiId: true,
      },
    });
    if (!clinic) throw new QueueError('Clinic not found', 404);
    if (isClinicPaused(clinic)) {
      throw new QueueError('Clinic subscription is paused', 402);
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
      },
      include: {
        patient: { select: { id: true, mrn: true, name: true, phone: true, preferredLang: true } },
        doctor: { select: { id: true, name: true, specialty: true } },
      },
    });

    return { token, clinic, dateKey };
  });
}
