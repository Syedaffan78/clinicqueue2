const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
  'guerrillamail.com',
  'throwawaymail.com',
  'trashmail.com',
]);

export function validateEmailSyntax(raw: string): { valid: boolean; email: string; reason?: string } {
  const email = String(raw || '').trim().toLowerCase();
  if (!email || email.length > 254) {
    return { valid: false, email, reason: 'Enter a valid email address.' };
  }
  if (email.includes('..')) {
    return { valid: false, email, reason: 'Email cannot contain consecutive dots.' };
  }
  const re = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/;
  if (!re.test(email)) {
    return { valid: false, email, reason: 'Enter a valid email format (e.g. name@hospital.hms).' };
  }
  const domain = email.split('@')[1] || '';
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return { valid: false, email, reason: 'Disposable email domains are not allowed.' };
  }
  return { valid: true, email };
}
