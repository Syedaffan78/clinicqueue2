import { describe, expect, it } from 'vitest';
import {
  buildDefaultRolePermissions,
  computeAvgMins,
  formatOpdHoursFromShifts,
  isClinicPaused,
  isValidPhone10,
  normalizePhone10,
  padToken,
  PLAN_ENTITLEMENTS,
  RECEPTIONIST_PRESETS,
} from './domain';
import {
  buildBookingWhatsAppPayload,
  parseInboundWhatsApp,
  signInvoicePublicAccess,
  verifyInvoicePublicAccess,
} from './whatsapp';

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

  it('normalizes and validates 10-digit patient mobile numbers', () => {
    expect(normalizePhone10('+91 98450-11223')).toBe('9845011223');
    expect(isValidPhone10('9845011223')).toBe(true);
    expect(isValidPhone10('984501122')).toBe(false);
  });
});
