import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

const createEncounterSchema = z.object({
  patientId: z.string().min(1),
  doctorId: z.string().min(1),
  queueTokenId: z.string().optional(),
  vitals: z.record(z.string()).optional(),
  chiefComplaint: z.string().max(500).default(''),
  diagnosis: z.string().max(500).default(''),
  soapNotes: z.string().max(2000).default(''),
  prescriptionItems: z
    .array(
      z.object({
        drug: z.string().min(1),
        dosage: z.string().default(''),
        frequency: z.string().default('1-0-1'),
        duration: z.string().default('5 days'),
        instructions: z.string().default('After food'),
      })
    )
    .default([]),
  consultationFee: z.number().int().min(0).default(500),
  labTests: z.array(z.string().min(1)).default([]),
  completeToken: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('EMR_CONSULTATION', 'canRead');
    const patientId = req.nextUrl.searchParams.get('patientId') || undefined;

    const encounters = await db.encounter.findMany({
      where: { clinicId, ...(patientId ? { patientId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        patient: { select: { id: true, mrn: true, name: true, phone: true } },
        doctor: { select: { id: true, name: true, specialty: true } },
        prescription: true,
        invoice: { select: { id: true, invoiceNo: true, total: true, status: true } },
      },
    });

    return NextResponse.json({ encounters });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { clinicId, user } = await requireTenantSession('EMR_CONSULTATION', 'canCreate');
    const parsed = createEncounterSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;

    const created = await db.$transaction(async (tx) => {
      const encounter = await tx.encounter.create({
        data: {
          clinicId,
          patientId: d.patientId,
          doctorId: d.doctorId,
          queueTokenId: d.queueTokenId ?? null,
          vitals: d.vitals ?? {},
          chiefComplaint: d.chiefComplaint,
          diagnosis: d.diagnosis,
          soapNotes: d.soapNotes,
        },
      });

      if (d.prescriptionItems.length > 0) {
        const rx = await tx.prescription.create({
          data: {
            clinicId,
            encounterId: encounter.id,
            items: d.prescriptionItems,
          },
        });
        await tx.pharmacyDispense.create({
          data: {
            clinicId,
            prescriptionId: rx.id,
            patientId: d.patientId,
            status: 'PENDING',
          },
        });
      }

      if (d.labTests.length > 0) {
        await tx.labOrder.createMany({
          data: d.labTests.map((testName) => ({
            clinicId,
            patientId: d.patientId,
            doctorId: d.doctorId,
            encounterId: encounter.id,
            testName,
          })),
        });
      }

      if (d.completeToken && d.queueTokenId) {
        await tx.queueToken.updateMany({
          where: { id: d.queueTokenId, clinicId },
          data: { status: 'DONE', doneAt: new Date() },
        });
      }

      const invCount = await tx.invoice.count({ where: { clinicId } });
      const invoiceNo = `INV-${String(invCount + 1).padStart(5, '0')}`;
      await tx.invoice.create({
        data: {
          clinicId,
          patientId: d.patientId,
          encounterId: encounter.id,
          invoiceNo,
          items: [{ label: 'OPD Consultation', qty: 1, rate: d.consultationFee }],
          subtotal: d.consultationFee,
          total: d.consultationFee,
          status: 'UNPAID',
        },
      });

      await tx.auditLog.create({
        data: {
          clinicId,
          userId: user.id,
          action: 'ENCOUNTER_SAVED',
          entityType: 'Encounter',
          entityId: encounter.id,
        },
      });

      return encounter;
    });

    return NextResponse.json({ encounter: created }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
