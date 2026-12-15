import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { LabOrderStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

const createLabSchema = z.object({
  patientId: z.string().min(1),
  doctorId: z.string().min(1),
  testName: z.string().min(2).max(120),
  fee: z.number().int().min(0).default(350),
});

const patchLabSchema = z.object({
  orderId: z.string().min(1),
  status: z.nativeEnum(LabOrderStatus),
  resultSummary: z.string().max(1000).optional(),
});

export async function GET() {
  try {
    const { clinicId } = await requireTenantSession('LAB_LIS', 'canRead');
    const [orders, patients, doctors] = await Promise.all([
      db.labOrder.findMany({
        where: { clinicId },
        orderBy: { createdAt: 'desc' },
        take: 40,
        include: {
          patient: { select: { id: true, mrn: true, name: true, phone: true } },
          doctor: { select: { id: true, name: true } },
        },
      }),
      db.patient.findMany({ where: { clinicId }, take: 30, orderBy: { updatedAt: 'desc' }, select: { id: true, name: true, mrn: true } }),
      db.doctor.findMany({ where: { clinicId, isActive: true }, select: { id: true, name: true } }),
    ]);
    return NextResponse.json({ orders, patients, doctors });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('LAB_LIS', 'canCreate');
    const parsed = createLabSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

    const order = await db.labOrder.create({
      data: {
        clinicId,
        patientId: parsed.data.patientId,
        doctorId: parsed.data.doctorId,
        testName: parsed.data.testName,
        fee: parsed.data.fee,
      },
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('LAB_LIS', 'canUpdate');
    const parsed = patchLabSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

    const updated = await db.labOrder.updateMany({
      where: { id: parsed.data.orderId, clinicId },
      data: {
        status: parsed.data.status,
        ...(parsed.data.resultSummary !== undefined ? { resultSummary: parsed.data.resultSummary } : {}),
      },
    });
    return NextResponse.json({ updated });
  } catch (err) {
    return apiError(err);
  }
}
