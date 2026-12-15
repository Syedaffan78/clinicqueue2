import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

const addMedSchema = z.object({
  name: z.string().min(2).max(120),
  sku: z.string().min(2).max(40),
  stockQty: z.number().int().min(0),
  unitPrice: z.number().int().min(0),
});

const dispenseSchema = z.object({
  dispenseId: z.string().min(1),
  totalAmount: z.number().int().min(0).default(0),
});

export async function GET() {
  try {
    const { clinicId } = await requireTenantSession('PHARMACY', 'canRead');
    const [dispenses, medications] = await Promise.all([
      db.pharmacyDispense.findMany({
        where: { clinicId },
        orderBy: { createdAt: 'desc' },
        take: 40,
        include: {
          patient: { select: { id: true, mrn: true, name: true } },
          prescription: { select: { items: true } },
        },
      }),
      db.medication.findMany({
        where: { clinicId },
        orderBy: { name: 'asc' },
      }),
    ]);
    return NextResponse.json({ dispenses, medications });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('PHARMACY', 'canCreate');
    const parsed = addMedSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

    const med = await db.medication.upsert({
      where: { clinicId_sku: { clinicId, sku: parsed.data.sku } },
      update: {
        name: parsed.data.name,
        stockQty: { increment: parsed.data.stockQty },
        unitPrice: parsed.data.unitPrice,
      },
      create: { clinicId, ...parsed.data },
    });
    return NextResponse.json({ medication: med }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('PHARMACY', 'canUpdate');
    const parsed = dispenseSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

    const updated = await db.pharmacyDispense.updateMany({
      where: { id: parsed.data.dispenseId, clinicId, status: 'PENDING' },
      data: {
        status: 'DISPENSED',
        totalAmount: parsed.data.totalAmount,
        dispensedAt: new Date(),
      },
    });
    return NextResponse.json({ updated });
  } catch (err) {
    return apiError(err);
  }
}
