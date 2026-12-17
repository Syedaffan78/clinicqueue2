import { describe, expect, it } from 'vitest';
import {
  buildDefaultRolePermissions,
  computeAvgMins,
  formatInvoiceNo,
  formatOpdHoursFromShifts,
  isClinicPaused,
  isValidEmail,
  isValidPaymentRef,
  isValidPhone10,
  isValidSlug,
  isValidUpiId,
  normalizePhone10,
  padToken,
  PLAN_ENTITLEMENTS,
  RECEPTIONIST_PRESETS,
  sanitizeDigits,
} from './domain';
import {
  buildBookingWhatsAppPayload,
  parseInboundWhatsApp,
  signInvoicePublicAccess,
  verifyInvoicePublicAccess,
} from './whatsapp';
import { checkRateLimit } from './rate-limit';
import { emitClinicEvent, subscribeClinicEvents } from './events';
import { validateEmailSyntax } from './email-validator';
import { buildWelcomeEmailHtml } from './email';

describe('domain rules', () => {
  it('enforces 3-day grace period before pausing clinic', () => {
    const renew = new Date('2026-12-01T00:00:00Z');
    const withinGrace = new Date('2026-12-03T12:00:00Z').getTime();
    const afterGrace = new Date('2026-12-04T00:00:01Z').getTime();

    expect(isClinicPaused({ status: 'ACTIVE', renewsAt: renew, graceDays: 3 }, withinGrace)).toBe(false);
    expect(isClinicPaused({ status: 'ACTIVE', renewsAt: renew, graceDays: 3 }, afterGrace)).toBe(true);
    expect(isClinicPaused({ status: 'SUSPENDED', renewsAt: renew, graceDays: 3 }, withinGrace)).toBe(true);
  });

  it('computes rolling average wait time from last 12 completed tokens', () => {
    const base = Date.now();
    const tokens = Array.from({ length: 5 }, (_, i) => ({
      status: 'DONE',
      calledAt: new Date(base + i * 600_000),
      doneAt: new Date(base + i * 600_000 + 8 * 60_000),
    }));
    expect(computeAvgMins(tokens, 12)).toBe(8);
    expect(computeAvgMins([], 12)).toBe(12);
  });

  it('builds default OPD RBAC matrix and receptionist presets', () => {
    const rows = buildDefaultRolePermissions('clinic-1');
    const recBilling = rows.find((r) => r.role === 'RECEPTIONIST' && r.moduleKey === 'OPD_BILLING');
    const docQueue = rows.find((r) => r.role === 'DOCTOR' && r.moduleKey === 'OPD_QUEUE');

    expect(recBilling?.canCreate).toBe(true);
    expect(docQueue?.canUpdate).toBe(true);
    expect(PLAN_ENTITLEMENTS.ULTRA.dailyTokenCap).toBe(400);
    expect(padToken(7)).toBe('007');
    expect(RECEPTIONIST_PRESETS.FRONT_DESK.permissions.find((p) => p.moduleKey === 'SETTINGS')?.canUpdate).toBe(false);
    expect(RECEPTIONIST_PRESETS.SENIOR_RECEPTIONIST.permissions.find((p) => p.moduleKey === 'SETTINGS')?.canUpdate).toBe(true);
  });

  it('formats OPD hours from shift timings', () => {
    const formatted = formatOpdHoursFromShifts({
      Morning: { start: '09:00', end: '13:00', enabled: true },
      Evening: { start: '17:30', end: '20:30', enabled: true },
    });
    expect(formatted).toContain('9:00 AM - 1:00 PM');
    expect(formatted).toContain('5:30 PM - 8:30 PM');
  });

  it('parses Meta WhatsApp Cloud API inbound BOOK-slug message', () => {
    const parsed = parseInboundWhatsApp({
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ profile: { name: 'Aarav' } }],
                messages: [{ from: '919845011223', text: { body: 'BOOK-sanjeevani-hospital' } }],
              },
            },
          ],
        },
      ],
    });
    expect(parsed?.clinicSlug).toBe('sanjeevani-hospital');
    expect(parsed?.waId).toBe('919845011223');
    expect(parsed?.profileName).toBe('Aarav');
  });

  it('builds WhatsApp booking link with tracking & signed invoice URL', () => {
    const payload = buildBookingWhatsAppPayload({
      clinicName: 'Sharma Clinic',
      clinicSlug: 'sharma-clinic',
      countryCode: '91',
      patientName: 'Aarav',
      patientPhone: '9845011223',
      doctorName: 'Dr. Rakesh Sharma',
      tokenNumber: 12,
      shift: 'Morning',
      dateKey: '2026-12-16',
      invoiceId: 'inv-123',
      invoiceNo: 'INV-20261216-0001',
      amountPaid: 400,
      paymentMethod: 'CASH',
      baseUrl: 'https://opd.example.com',
    });

    expect(payload.whatsappUrl).toContain('https://wa.me/919845011223?text=');
    expect(payload.trackUrl).toContain('/track/sharma-clinic?token=12');
    expect(payload.invoiceUrl).toContain('/api/billing/inv-123/pdf?sig=');

    const sig = signInvoicePublicAccess('inv-123');
    expect(verifyInvoicePublicAccess('inv-123', sig)).toBe(true);
    expect(verifyInvoicePublicAccess('inv-123', 'bad-sig')).toBe(false);
  });

  it('normalizes and validates 10-digit patient mobile numbers and clinic fields', () => {
    expect(normalizePhone10('+91 98450-11223')).toBe('9845011223');
    expect(isValidPhone10('9845011223')).toBe(true);
    expect(isValidPhone10('984501122')).toBe(false);
    expect(isValidPhone10('0000000000')).toBe(false);
    expect(isValidEmail('admin@sanjeevani.hms')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidUpiId('clinic@okaxis')).toBe(true);
    expect(isValidUpiId('invalid-upi')).toBe(false);
    expect(isValidSlug('sanjeevani-hospital')).toBe(true);
    expect(isValidSlug('Bad Slug!')).toBe(false);
    expect(sanitizeDigits('+91 98abc45011223', 10)).toBe('9198450112');
    expect(isValidPaymentRef('UPI', '435219876543')).toBe(true);
    expect(isValidPaymentRef('UPI', '123')).toBe(false);
    expect(isValidPaymentRef('CARD', '4829')).toBe(true);
    expect(isValidPaymentRef('CARD', '12')).toBe(false);
  });

  it('formats hospital-date-patient invoice numbers and enforces rate limits', () => {
    expect(formatInvoiceNo('Sanjeevani Hospital', '2026-12-17', 'MRN-00012')).toBe('SANJ-20261217-00012');
    expect(formatInvoiceNo('City Care', '2026-12-17', 'MRN-00005', 2)).toBe('CITY-20261217-00005-2');

    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).ok).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).ok).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).ok).toBe(false);
  });

  it('delivers clinic-scoped pub/sub events and cleans up listeners', () => {
    const received: string[] = [];
    const unsub = subscribeClinicEvents('clinic-abc', (ev) => received.push(ev.type));
    emitClinicEvent('clinic-abc', 'queue_updated');
    emitClinicEvent('clinic-other', 'queue_updated');
    unsub();
    emitClinicEvent('clinic-abc', 'opd_status_changed');
    expect(received).toEqual(['queue_updated']);
  });

  it('validates email syntax/disposable domains and renders minimal welcome templates', () => {
    expect(validateEmailSyntax('dr.meera@sanjeevani.hms').valid).toBe(true);
    expect(validateEmailSyntax('bad..dot@hospital.com').valid).toBe(false);
    expect(validateEmailSyntax('spam@mailinator.com').valid).toBe(false);

    const docHtml = buildWelcomeEmailHtml({
      to: 'dr.meera@sanjeevani.hms',
      recipientName: 'Dr. Meera Iyer',
      role: 'DOCTOR',
      hospitalName: 'Sanjeevani Hospital',
      hospitalSlug: 'sanjeevani-hospital',
      temporaryPassword: 'Demo@1234',
      loginUrl: 'https://app.example.com/login',
      plan: 'ULTRA',
      renewsAt: new Date('2027-01-17T00:00:00Z'),
    });
    expect(docHtml).toContain('Sanjeevani Hospital');
    expect(docHtml).toContain('QueueFlow HMS');
    expect(docHtml).toContain('Subscription Plan · ULTRA');

    const recHtml = buildWelcomeEmailHtml({
      to: 'desk@sanjeevani.hms',
      recipientName: 'Ananya',
      role: 'RECEPTIONIST',
      hospitalName: 'Sanjeevani Hospital',
      hospitalSlug: 'sanjeevani-hospital',
      temporaryPassword: 'Demo@1234',
      loginUrl: 'https://app.example.com/login',
    });
    expect(recHtml).toContain('Receptionist');
    expect(recHtml).not.toContain('Subscription Plan');
  });
});
