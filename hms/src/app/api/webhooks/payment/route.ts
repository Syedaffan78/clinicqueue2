import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { apiError } from '@/lib/http';
import { settlePaymentIntentIdempotent } from '@/lib/payment-intent';

function verifyHmacSha256(raw: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

/**
 * Automatic Payment Confirmation Webhook.
 * Supports:
 * 1) Razorpay signed webhooks (X-Razorpay-Signature + RAZORPAY_WEBHOOK_SECRET)
 * 2) Direct UPI Notification Bridge (X-Payment-Secret + PAYMENT_WEBHOOK_SECRET)
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const rzpSig = req.headers.get('x-razorpay-signature');
    const customSecret = req.headers.get('x-payment-secret');

    const rzpSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const paySecret = process.env.PAYMENT_WEBHOOK_SECRET;

    let authorized = false;
    if (rzpSecret && rzpSig && verifyHmacSha256(rawBody, rzpSig, rzpSecret)) {
      authorized = true;
    } else if (paySecret && customSecret && customSecret === paySecret) {
      authorized = true;
    }

    if (!authorized) {
      return NextResponse.json({ error: 'Invalid or missing webhook signature' }, { status: 401 });
    }

    const body = JSON.parse(rawBody) as Record<string, unknown>;

    // Extract providerRef & UTR from either Razorpay payload or direct UPI bridge payload
    let providerRef = typeof body.providerRef === 'string' ? body.providerRef.trim() : '';
    let utr = typeof body.utr === 'string' ? body.utr.trim() : '';

    const payload = body.payload as Record<string, unknown> | undefined;
    const paymentEntity = (payload?.payment as Record<string, unknown> | undefined)?.entity as
      | Record<string, unknown>
      | undefined;
    if (paymentEntity) {
      const notes = paymentEntity.notes as Record<string, unknown> | undefined;
      if (!providerRef && typeof notes?.providerRef === 'string') {
        providerRef = notes.providerRef.trim();
      }
      const acquirer = paymentEntity.acquirer_data as Record<string, unknown> | undefined;
      if (!utr && typeof acquirer?.rrn === 'string') {
        utr = acquirer.rrn.trim();
      }
      if (!utr && typeof paymentEntity.id === 'string') {
        utr = paymentEntity.id.trim();
      }
    }

    if (!providerRef) {
      return NextResponse.json({ ok: true, ignored: 'missing_provider_ref' });
    }

    const intent = await db.paymentIntent.findFirst({
      where: { providerRef },
      orderBy: { createdAt: 'desc' },
    });
    if (!intent) {
      return NextResponse.json({ error: 'PaymentIntent not found' }, { status: 404 });
    }

    const settled = await settlePaymentIntentIdempotent({
      intentId: intent.id,
      utr: utr || providerRef,
      baseUrl: req.nextUrl.origin,
    });

    return NextResponse.json({
      ok: true,
      alreadySettled: settled.alreadySettled,
      tokenNumber: settled.booking.tokenNumber,
    });
  } catch (err) {
    return apiError(err);
  }
}
