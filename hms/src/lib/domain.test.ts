import { describe, expect, it } from 'vitest';
import {
  buildDefaultRolePermissions,
  computeAvgMins,
  isClinicPaused,
  isValidPhone10,
  normalizePhone10,
  padToken,
  PLAN_ENTITLEMENTS,
} from './domain';
import { parseInboundWhatsApp } from './whatsapp';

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

  it('builds default Frappe-style RBAC matrix per role and module', () => {
    const rows = buildDefaultRolePermissions('clinic-1');
    const recBilling = rows.find((r) => r.role === 'RECEPTIONIST' && r.moduleKey === 'OPD_BILLING');
    const recEmr = rows.find((r) => r.role === 'RECEPTIONIST' && r.moduleKey === 'EMR_CONSULTATION');
    const docEmr = rows.find((r) => r.role === 'DOCTOR' && r.moduleKey === 'EMR_CONSULTATION');

    expect(recBilling?.canCreate).toBe(true);
    expect(recEmr?.canRead).toBe(false);
    expect(docEmr?.canCreate).toBe(true);
    expect(PLAN_ENTITLEMENTS.ULTRA.dailyTokenCap).toBe(300);
    expect(padToken(7)).toBe('007');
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

  it('normalizes and validates 10-digit patient mobile numbers', () => {
    expect(normalizePhone10('+91 98450-11223')).toBe('9845011223');
    expect(isValidPhone10('9845011223')).toBe(true);
    expect(isValidPhone10('984501122')).toBe(false);
  });
});
