import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isValidPaymentRef } from '@/lib/domain';
import { apiError } from '@/lib/http';
import { settlePaymentIntentIdempotent } from '@/lib/payment-intent';

const confirmSchema = z.object({
  intentId: z.string().min(1),
  paymentMethod: z.enum(['UPI', 'CARD']),
  paymentRef: z.string().trim().min(4).max(80),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = confirmSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid payment reference / UTR is required.' }, { status: 400 });
    }

    const { intentId, paymentMethod, paymentRef } = parsed.data;
    if (!isValidPaymentRef(paymentMethod, paymentRef)) {
      return NextResponse.json(
        {
          error:
            paymentMethod === 'UPI'
              ? 'Enter a valid 12-digit UPI UTR or transaction reference.'
              : 'Enter a valid Card approval / last-4 reference (4-16 characters).',
        },
        { status: 400 }
      );
    }

    const result = await settlePaymentIntentIdempotent({
      intentId,
      utr: paymentRef,
      baseUrl: req.nextUrl.origin,
    });

    return NextResponse.json(result.booking, { status: result.alreadySettled ? 200 : 201 });
  } catch (err) {
    return apiError(err);
  }
}
