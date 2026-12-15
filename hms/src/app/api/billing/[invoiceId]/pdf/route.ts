import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';
import { renderInvoicePdfBuffer } from '@/lib/invoice-pdf';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const { clinicId } = await requireTenantSession('OPD_BILLING', 'canRead');
    const { invoiceId } = await context.params;

    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, clinicId },
      include: {
        clinic: { select: { name: true, phone: true, upiId: true } },
        patient: { select: { name: true, mrn: true, phone: true } },
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    let qrDataUrl: string | undefined;
    if (invoice.clinic.upiId && invoice.total > 0) {
      const upiUri = `upi://pay?pa=${encodeURIComponent(invoice.clinic.upiId)}&pn=${encodeURIComponent(
        invoice.clinic.name
      )}&am=${invoice.total}&cu=INR&tn=${encodeURIComponent(invoice.invoiceNo)}`;
      qrDataUrl = await QRCode.toDataURL(upiUri, { margin: 1, width: 160 });
    }

    const items = Array.isArray(invoice.items)
      ? (invoice.items as Array<{ label: string; qty: number; rate: number }>)
      : [];

    const buffer = await renderInvoicePdfBuffer({
      invoiceNo: invoice.invoiceNo,
      createdAt: invoice.createdAt.toISOString(),
      status: invoice.status,
      paymentMethod: invoice.paymentMethod,
      subtotal: invoice.subtotal,
      discount: invoice.discount,
      total: invoice.total,
      items,
      clinic: invoice.clinic,
      patient: invoice.patient,
      qrDataUrl,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${invoice.invoiceNo}.pdf"`,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
