import crypto from 'node:crypto';
import { padToken } from '@/lib/domain';

/**
 * Transactional-only WhatsApp policy:
 * Only dispatch OPD booking confirmations (token + live tracking + invoice PDF)
 * to patients who just booked. Never send bulk promotional or cold messages.
 */
export const WHATSAPP_CAPS = { BASIC: 60, PRO: 150, ULTRA: 400 } as const;

const recentDispatches = new Map<string, number>();
const DEDUPE_WINDOW_MS = 10 * 60_000;

function isDuplicateDispatch(key: string): boolean {
  const now = Date.now();
  const prev = recentDispatches.get(key);
  if (prev && now - prev < DEDUPE_WINDOW_MS) return true;
  if (recentDispatches.size > 500) {
    for (const [k, ts] of recentDispatches) {
      if (now - ts >= DEDUPE_WINDOW_MS) recentDispatches.delete(k);
    }
  }
  recentDispatches.set(key, now);
  return false;
}

export interface InboundMessage {
  waId: string;
  profileName: string;
  text: string;
  buttonId: string;
  clinicSlug: string;
}

export function parseInboundWhatsApp(body: unknown): InboundMessage | null {
  const b = body as Record<string, unknown> | null;
  const entry = Array.isArray(b?.entry) ? (b.entry[0] as Record<string, unknown>) : null;
  const change = Array.isArray(entry?.changes) ? (entry.changes[0] as Record<string, unknown>) : null;
  const value = (change?.value as Record<string, unknown>) ?? null;
  const msg = Array.isArray(value?.messages) ? (value.messages[0] as Record<string, unknown>) : null;
  if (!msg) return null;

  const contacts = Array.isArray(value?.contacts) ? (value.contacts[0] as Record<string, unknown>) : {};
  const waId = String(msg.from ?? '').replace(/\D/g, '');
  const textObj = msg.text as Record<string, unknown> | undefined;
  const text = String(textObj?.body ?? '').slice(0, 200);
  const interactive = msg.interactive as Record<string, unknown> | undefined;
  const btnReply = interactive?.button_reply as Record<string, unknown> | undefined;
  const buttonId = String(btnReply?.id ?? '');

  let clinicSlug = '';
  const fromText = text.match(/^\s*BOOK-([a-zA-Z0-9-]{1,64})\s*$/);
  if (fromText) clinicSlug = fromText[1];
  const fromButton = buttonId.match(/^(?:BOOK|NAME)\|([a-zA-Z0-9-]{1,64})/);
  if (!clinicSlug && fromButton) clinicSlug = fromButton[1];

  const profile = contacts?.profile as Record<string, unknown> | undefined;

  return {
    waId,
    profileName: String(profile?.name ?? '').slice(0, 60),
    text,
    buttonId,
    clinicSlug,
  };
}

export function fmtWait(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m <= 1) return 'any moment now';
  return `about ${m} min`;
}

function getSigningSecret(): string {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'queueflow-invoice-secret';
}

export function signInvoicePublicAccess(invoiceId: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`inv:${invoiceId}`)
    .digest('hex')
    .slice(0, 24);
}

export function verifyInvoicePublicAccess(invoiceId: string, token: string): boolean {
  if (!token) return false;
  const expected = signInvoicePublicAccess(invoiceId);
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token));
  } catch {
    return false;
  }
}

export function buildAppBaseUrl(fallbackOrigin?: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL;
  if (configured && configured.trim()) {
    return configured.replace(/\/+$/, '');
  }
  if (fallbackOrigin) {
    return fallbackOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export interface BookingWhatsAppParams {
  clinicName: string;
  clinicSlug: string;
  countryCode: string;
  patientName: string;
  patientPhone: string;
  doctorName: string;
  tokenNumber: number;
  shift: string;
  dateKey: string;
  invoiceId?: string | null;
  invoiceNo?: string | null;
  invoicePdfBase64?: string | null;
  amountPaid?: number | null;
  paymentMethod?: string | null;
  baseUrl?: string;
}

export function buildBookingWhatsAppPayload(p: BookingWhatsAppParams) {
  const base = buildAppBaseUrl(p.baseUrl);
  const trackUrl = `${base}/track/${p.clinicSlug}?token=${p.tokenNumber}&dt=${encodeURIComponent(p.dateKey)}&shift=${encodeURIComponent(p.shift)}`;
  const invoiceUrl = p.invoiceId
    ? `${base}/api/billing/${p.invoiceId}/pdf?sig=${signInvoicePublicAccess(p.invoiceId)}`
    : null;

  const lines = [
    `*${p.clinicName}*`,
    `Token *#${padToken(p.tokenNumber)}* · ${p.shift} Shift (${p.dateKey})`,
    `Doctor: ${p.doctorName}`,
  ];

  if (p.invoiceNo && typeof p.amountPaid === 'number') {
    lines.push(`Receipt: ${p.invoiceNo} · ₹${p.amountPaid} (${p.paymentMethod || 'PAID'})`);
  }

  lines.push('', `Live Queue: ${trackUrl}`);
  if (invoiceUrl) {
    lines.push(`Invoice PDF: ${invoiceUrl}`);
  }

  const messageText = lines.join('\n');
  const digits = `${p.countryCode.replace(/\D/g, '') || '91'}${p.patientPhone.replace(/\D/g, '')}`;
  const whatsappUrl = `https://wa.me/${digits}?text=${encodeURIComponent(messageText)}`;

  return {
    trackUrl,
    invoiceUrl,
    messageText,
    whatsappUrl,
    recipientDigits: digits,
  };
}

export async function dispatchWhatsAppBookingConfirmation(p: BookingWhatsAppParams): Promise<{
  trackUrl: string;
  invoiceUrl: string | null;
  messageText: string;
  whatsappUrl: string;
  autoSent: boolean;
  provider: 'evolution' | 'webhook' | 'meta_cloud' | 'none';
}> {
  const payload = buildBookingWhatsAppPayload(p);
  const dedupeKey = `${p.clinicSlug}:${p.patientPhone}:${p.dateKey}:${p.tokenNumber}`;
  if (!p.tokenNumber || p.tokenNumber <= 0 || isDuplicateDispatch(dedupeKey)) {
    return { ...payload, autoSent: false, provider: 'none' };
  }

  // 1. Evolution API (supports both Baileys clinic SIM and Official Meta Cloud API)
  const evoUrl = process.env.EVOLUTION_API_URL?.replace(/\/+$/, '');
  const evoKey = process.env.EVOLUTION_API_KEY;
  const evoInstance = process.env.EVOLUTION_INSTANCE;
  if (evoUrl && evoKey && evoInstance) {
    try {
      const headers = { 'Content-Type': 'application/json', apikey: evoKey };
      const textRes = await fetch(`${evoUrl}/message/sendText/${encodeURIComponent(evoInstance)}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          number: payload.recipientDigits,
          text: payload.messageText,
        }),
      });

      const pdfMedia = p.invoicePdfBase64 || payload.invoiceUrl;
      if (textRes.ok && pdfMedia) {
        await fetch(`${evoUrl}/message/sendMedia/${encodeURIComponent(evoInstance)}`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            number: payload.recipientDigits,
            mediatype: 'document',
            mimetype: 'application/pdf',
            media: pdfMedia,
            fileName: p.invoiceNo ? `${p.invoiceNo}.pdf` : 'invoice.pdf',
            caption: `${p.clinicName} · OPD Invoice ${p.invoiceNo ?? ''}`.trim(),
          }),
        }).catch(() => {});
      }

      if (textRes.ok) {
        return { ...payload, autoSent: true, provider: 'evolution' };
      }
    } catch {
      // fall through to other providers
    }
  }

  // 2. Custom Webhook / Local WhatsApp Web Bridge (scripts/whatsapp-bridge.mjs)
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
  if (webhookUrl && webhookUrl.trim()) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.WHATSAPP_WEBHOOK_SECRET) {
        headers.Authorization = `Bearer ${process.env.WHATSAPP_WEBHOOK_SECRET}`;
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: payload.recipientDigits,
          clinicName: p.clinicName,
          patientName: p.patientName,
          doctorName: p.doctorName,
          tokenNumber: padToken(p.tokenNumber),
          shift: p.shift,
          dateKey: p.dateKey,
          invoiceNo: p.invoiceNo ?? null,
          amountPaid: p.amountPaid ?? null,
          paymentMethod: p.paymentMethod ?? null,
          trackUrl: payload.trackUrl,
          invoiceUrl: payload.invoiceUrl,
          invoiceFilename: p.invoiceNo ? `${p.invoiceNo}.pdf` : 'invoice.pdf',
          invoiceMimeType: 'application/pdf',
          invoicePdfBase64: p.invoicePdfBase64 ?? null,
          message: payload.messageText,
        }),
      });
      if (res.ok) {
        return { ...payload, autoSent: true, provider: 'webhook' };
      }
    } catch {
      // fall through to Meta Cloud API if configured
    }
  }

  // 2. Meta WhatsApp Cloud API (Utility Template if configured, else 24h-window text)
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME;

  if (!token || !phoneId) {
    return { ...payload, autoSent: false, provider: 'none' };
  }

  try {
    const body = templateName
      ? {
          messaging_product: 'whatsapp',
          to: payload.recipientDigits,
          type: 'template',
          template: {
            name: templateName,
            language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: p.patientName },
                  { type: 'text', text: p.clinicName },
                  { type: 'text', text: `#${padToken(p.tokenNumber)}` },
                  { type: 'text', text: p.doctorName },
                  { type: 'text', text: p.shift },
                  { type: 'text', text: payload.trackUrl },
                  { type: 'text', text: payload.invoiceUrl || payload.trackUrl },
                ],
              },
            ],
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: payload.recipientDigits,
          type: 'text',
          text: { preview_url: true, body: payload.messageText },
        };

    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (res.ok && payload.invoiceUrl) {
      await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: payload.recipientDigits,
          type: 'document',
          document: {
            link: payload.invoiceUrl,
            filename: p.invoiceNo ? `${p.invoiceNo}.pdf` : 'invoice.pdf',
            caption: `${p.clinicName} · OPD Invoice ${p.invoiceNo ?? ''}`.trim(),
          },
        }),
      }).catch(() => {});
    }

    return { ...payload, autoSent: res.ok, provider: 'meta_cloud' };
  } catch {
    return { ...payload, autoSent: false, provider: 'meta_cloud' };
  }
}
