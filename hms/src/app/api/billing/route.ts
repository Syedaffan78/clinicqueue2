import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { PaymentMethod } from '@prisma/client';
import { db } from '@/lib/db';
import { formatInvoiceNo, todayKey } from '@/lib/domain';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

const createInvoiceSchema = z.object({
  patientId: z.string().min(1),
  items: z.array(
    z.object({
      label: z.string().min(1),
      qty: z.number().int().min(1).default(1),
      rate: z.number().int().min(0),
    })
  ),
  discount: z.number().int().min(0).default(0),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
  markPaid: z.boolean().optional(),
});

const settleInvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  paymentMethod: z.nativeEnum(PaymentMethod),
});

export async function GET() {
  try {
    const { clinicId } = await requireTenantSession('OPD_BILLING', 'canRead');
    const [clinic, invoices] = await Promise.all([
      db.clinic.findUniqueOrThrow({
        where: { id: clinicId },
        select: {
          upiId: true,
          name: true,
          phone: true,
          address: true,
          tagline: true,
          logoUrl: true,
          brandColor: true,
          countryCode: true,
        },
      }),
      db.invoice.findMany({
        where: { clinicId },
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          patient: { select: { id: true, mrn: true, name: true, phone: true } },
          queueToken: {
            select: {
              tokenNumber: true,
              shift: true,
              dateKey: true,
              doctor: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return NextResponse.json({ clinic, invoices });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('OPD_BILLING', 'canCreate');
    const parsed = createInvoiceSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;
    const subtotal = d.items.reduce((acc, i) => acc + i.qty * i.rate, 0);
    const total = Math.max(0, subtotal - d.discount);
    const isPaid = Boolean(d.markPaid && d.paymentMethod);

    const invoice = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`inv:${clinicId}`}))`;
      const [clinic, patient] = await Promise.all([
        tx.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { name: true, timezone: true } }),
        tx.patient.findFirst({ where: { id: d.patientId, clinicId }, select: { id: true, mrn: true } }),
      ]);
      if (!patient) {
        throw new Error('Patient not found in clinic');
      }
      const dateKey = todayKey(clinic.timezone);
      const baseNo = formatInvoiceNo(clinic.name, dateKey, patient.mrn, 1);
      const sameDayCount = await tx.invoice.count({
        where: { clinicId, invoiceNo: { startsWith: baseNo } },
      });
      const invoiceNo = formatInvoiceNo(clinic.name, dateKey, patient.mrn, sameDayCount + 1);

      return tx.invoice.create({
        data: {
          clinicId,
          patientId: d.patientId,
          invoiceNo,
          items: d.items,
          subtotal,
          discount: d.discount,
          total,
          status: isPaid ? 'PAID' : 'UNPAID',
          paymentMethod: isPaid ? d.paymentMethod : null,
          paidAt: isPaid ? new Date() : null,
        },
      });
    });

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('OPD_BILLING', 'canUpdate');
    const parsed = settleInvoiceSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const updated = await db.invoice.updateMany({
      where: { id: parsed.data.invoiceId, clinicId },
      data: {
        status: 'PAID',
        paymentMethod: parsed.data.paymentMethod,
        paidAt: new Date(),
      },
    });

    return NextResponse.json({ updated });
  } catch (err) {
    return apiError(err);
  }
}
