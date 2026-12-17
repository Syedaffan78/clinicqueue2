import { NextRequest, NextResponse } from 'next/server';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';
import { generateInvoicePdfById } from '@/lib/invoice-service';
import { verifyInvoicePublicAccess } from '@/lib/whatsapp';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const { invoiceId } = await context.params;
    const sig = req.nextUrl.searchParams.get('sig') || '';
    const isPublicSigned = verifyInvoicePublicAccess(invoiceId, sig);

    let clinicId: string | undefined;
    if (!isPublicSigned) {
      const session = await requireTenantSession('OPD_BILLING', 'canRead');
      clinicId = session.clinicId;
    }

    const pdf = await generateInvoicePdfById(invoiceId, clinicId);
    if (!pdf) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(pdf.buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${pdf.invoiceNo}.pdf"`,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
