import QRCode from 'qrcode';
import { db } from '@/lib/db';
import { renderInvoicePdfBuffer } from '@/lib/invoice-pdf';

export async function generateInvoicePdfById(invoiceId: string, clinicId?: string) {
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, ...(clinicId ? { clinicId } : {}) },
    include: {
      clinic: {
        select: {
          name: true,
          phone: true,
          upiId: true,
          address: true,
          tagline: true,
          logoUrl: true,
          brandColor: true,
        },
      },
      patient: { select: { name: true, mrn: true, phone: true } },
      queueToken: {
        select: {
          tokenNumber: true,
          shift: true,
          doctor: { select: { name: true } },
        },
      },
    },
  });

  if (!invoice) return null;

  let qrDataUrl: string | undefined;
  if (invoice.clinic.upiId && invoice.total > 0 && invoice.status !== 'PAID') {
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
    paymentRef: invoice.paymentRef,
    source: invoice.source,
    subtotal: invoice.subtotal,
    discount: invoice.discount,
    total: invoice.total,
    items,
    clinic: invoice.clinic,
    patient: invoice.patient,
    tokenInfo: invoice.queueToken
      ? {
          tokenNumber: invoice.queueToken.tokenNumber,
          shift: invoice.queueToken.shift,
          doctorName: invoice.queueToken.doctor.name,
        }
      : null,
    qrDataUrl,
  });

  return { invoiceNo: invoice.invoiceNo, buffer };
}
