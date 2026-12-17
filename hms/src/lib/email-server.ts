import dns from 'node:dns/promises';
import { validateEmailSyntax } from '@/lib/email-validator';

/**
 * Validates syntax + checks domain MX records (skipping internal .hms demo domains).
 * Fails open on DNS timeout/offline environments so local dev never blocks.
 */
export async function verifyEmailDeliverable(
  raw: string
): Promise<{ valid: boolean; email: string; reason?: string }> {
  const syntax = validateEmailSyntax(raw);
  if (!syntax.valid) return syntax;

  const domain = syntax.email.split('@')[1] || '';
  if (domain.endsWith('.hms') || domain.endsWith('.local') || domain === 'example.com') {
    return syntax;
  }

  try {
    const mxPromise = dns.resolveMx(domain);
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500));
    const records = await Promise.race([mxPromise, timeoutPromise]);
    if (records !== null && Array.isArray(records) && records.length === 0) {
      return {
        valid: false,
        email: syntax.email,
        reason: `Domain "${domain}" has no mail server (MX record) configured.`,
      };
    }
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return {
        valid: false,
        email: syntax.email,
        reason: `Email domain "${domain}" does not exist or cannot receive email.`,
      };
    }
  }

  return syntax;
}
