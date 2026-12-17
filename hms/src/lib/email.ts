import { Resend } from 'resend';
import type { PlanTier } from '@prisma/client';
import { PLAN_ENTITLEMENTS } from '@/lib/domain';
import { generateSubscriptionInvoicePdf } from '@/lib/subscription-pdf';

export interface WelcomeEmailParams {
  to: string;
  recipientName: string;
  role: 'DOCTOR' | 'RECEPTIONIST' | 'CLINIC_ADMIN';
  hospitalName: string;
  hospitalSlug: string;
  temporaryPassword?: string;
  loginUrl: string;
  plan?: PlanTier;
  renewsAt?: Date;
  isEmailUpdate?: boolean;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildWelcomeEmailHtml(p: WelcomeEmailParams): string {
  const roleLabel =
    p.role === 'DOCTOR' ? 'Doctor' : p.role === 'CLINIC_ADMIN' ? 'Hospital Admin' : 'Receptionist';
  const ent = p.plan ? PLAN_ENTITLEMENTS[p.plan] : null;
  const renewStr = p.renewsAt ? p.renewsAt.toISOString().slice(0, 10) : '';

  return `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:32px 16px;background:#f6f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111111;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid rgba(0,0,0,0.08);border-radius:14px;padding:28px;">
    <div style="font-size:13px;font-weight:700;color:#0075de;letter-spacing:-0.01em;">QueueFlow HMS</div>
    <h1 style="margin:10px 0 6px;font-size:22px;font-weight:600;letter-spacing:-0.02em;color:#000000;">
      ${p.isEmailUpdate ? 'Your workspace email was updated' : `Welcome to ${escapeHtml(p.hospitalName)}`}
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.55;color:#615d59;">
      Hi ${escapeHtml(p.recipientName)}, your <strong>${roleLabel}</strong> account on <strong>QueueFlow HMS</strong> for <strong>${escapeHtml(p.hospitalName)}</strong> is ready.
    </p>

    <div style="background:#f6f5f4;border-radius:10px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
      <div style="margin-bottom:6px;"><span style="color:#757575;">Email:</span> <strong>${escapeHtml(p.to)}</strong></div>
      ${
        p.temporaryPassword
          ? `<div><span style="color:#757575;">Password:</span> <code style="background:#ffffff;padding:2px 6px;border-radius:4px;border:1px solid rgba(0,0,0,0.08);">${escapeHtml(p.temporaryPassword)}</code></div>`
          : `<div><span style="color:#757575;">Hospital:</span> <strong>${escapeHtml(p.hospitalName)}</strong></div>`
      }
    </div>

    ${
      p.role === 'DOCTOR' && p.plan && ent
        ? `<div style="border:1px solid rgba(0,117,222,0.2);background:#e6f3fe;border-radius:10px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
            <div style="font-weight:600;color:#0075de;margin-bottom:4px;">Subscription Plan · ${p.plan}</div>
            <div style="color:#111111;">Up to ${ent.maxDoctors} Doctors · ${ent.dailyTokenCap} Daily Tokens${renewStr ? ` · Renews ${renewStr}` : ''}</div>
            <div style="color:#615d59;font-size:12px;margin-top:4px;">Your subscription invoice PDF is attached to this email.</div>
          </div>`
        : ''
    }

    <a href="${escapeHtml(p.loginUrl)}" style="display:inline-block;background:#0075de;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:8px;">
      Sign in to Workspace →
    </a>

    <p style="margin:24px 0 0;font-size:12px;color:#757575;">
      Sent by QueueFlow HMS on behalf of ${escapeHtml(p.hospitalName)}.
    </p>
  </div>
</body>
</html>`.trim();
}

/**
 * Sends a welcome email via Resend. Non-throwing so staff creation never fails
 * if RESEND_API_KEY is not configured yet.
 */
export async function sendWelcomeEmail(params: WelcomeEmailParams): Promise<{ sent: boolean; id?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.info(`[email:preview] Welcome email to ${params.to} (${params.role} @ ${params.hospitalName})`);
    return { sent: false };
  }

  try {
    const resend = new Resend(apiKey);
    const from = process.env.RESEND_FROM_EMAIL || 'QueueFlow HMS <onboarding@resend.dev>';
    const subject = params.isEmailUpdate
      ? `Email updated — ${params.hospitalName} (QueueFlow HMS)`
      : params.role === 'DOCTOR' && params.plan
      ? `Welcome to ${params.hospitalName} (${params.plan} Plan) — QueueFlow HMS`
      : `Welcome to ${params.hospitalName} — QueueFlow HMS`;

    const attachments: Array<{ filename: string; content: Buffer }> = [];
    if (params.role === 'DOCTOR' && params.plan && params.renewsAt && !params.isEmailUpdate) {
      const pdf = await generateSubscriptionInvoicePdf({
        clinicName: params.hospitalName,
        clinicSlug: params.hospitalSlug,
        plan: params.plan,
        renewsAt: params.renewsAt,
        recipientName: params.recipientName,
        recipientEmail: params.to,
      }).catch(() => null);
      if (pdf) {
        attachments.push({ filename: pdf.filename, content: pdf.buffer });
      }
    }

    const { data, error } = await resend.emails.send({
      from,
      to: params.to,
      subject,
      html: buildWelcomeEmailHtml(params),
      ...(attachments.length > 0 ? { attachments } : {}),
    });

    if (error) {
      console.error('[resend-error]', error);
      return { sent: false };
    }
    return { sent: true, id: data?.id };
  } catch (err) {
    console.error('[resend-exception]', err);
    return { sent: false };
  }
}
