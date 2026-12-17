import type { ModuleKey, PlanTier, UserRole } from '@prisma/client';

export const PLAN_ENTITLEMENTS: Record<
  PlanTier,
  {
    priceMonthlyInr: number;
    maxDoctors: number;
    dailyTokenCap: number;
    defaultModules: ModuleKey[];
  }
> = {
  BASIC: {
    priceMonthlyInr: 3999,
    maxDoctors: 1,
    dailyTokenCap: 60,
    defaultModules: ['OPD_QUEUE', 'PATIENT_MASTER', 'OPD_BILLING', 'WHATSAPP_QR', 'SETTINGS'],
  },
  PRO: {
    priceMonthlyInr: 5999,
    maxDoctors: 2,
    dailyTokenCap: 150,
    defaultModules: ['OPD_QUEUE', 'PATIENT_MASTER', 'OPD_BILLING', 'WHATSAPP_QR', 'SETTINGS'],
  },
  ULTRA: {
    priceMonthlyInr: 14999,
    maxDoctors: 4,
    dailyTokenCap: 400,
    defaultModules: ['OPD_QUEUE', 'PATIENT_MASTER', 'OPD_BILLING', 'WHATSAPP_QR', 'SETTINGS'],
  },
};

export const MODULE_CATALOG: Array<{
  key: ModuleKey;
  label: string;
  erpDomain: string;
  description: string;
  href: string;
  v1Implemented: boolean;
}> = [
  {
    key: 'OPD_QUEUE',
    label: 'OPD Queue & Reception',
    erpDomain: 'OPD · Queue Control',
    description: 'Walk-in & online tokens, doctor status, live calling.',
    href: '/app/desk',
    v1Implemented: true,
  },
  {
    key: 'PATIENT_MASTER',
    label: 'Patient Master',
    erpDomain: 'OPD · Patient Registry',
    description: 'Phone-deduplicated MRN registry and visit history.',
    href: '/app/patients',
    v1Implemented: true,
  },
  {
    key: 'OPD_BILLING',
    label: 'OPD Billing & Invoices',
    erpDomain: 'Accounts · OPD Invoice',
    description: 'Cash & online fee invoices with hospital branding.',
    href: '/app/billing',
    v1Implemented: true,
  },
  {
    key: 'WHATSAPP_QR',
    label: 'WhatsApp & Online Booking',
    erpDomain: 'Integrations · Messaging',
    description: 'Public live queue booking, fee checkout & WhatsApp links.',
    href: '/app/settings',
    v1Implemented: true,
  },
  {
    key: 'SETTINGS',
    label: 'Hospital Profile & Shifts',
    erpDomain: 'Admin · Branding & Timings',
    description: 'Logo branding, shift timings, and staff access.',
    href: '/app/settings',
    v1Implemented: true,
  },
];

export type PermissionAction = 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete';

export interface ModulePermissionInput {
  moduleKey: ModuleKey;
  canRead: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

export const RECEPTIONIST_PRESETS: Record<
  'SENIOR_RECEPTIONIST' | 'FRONT_DESK' | 'BILLING_DESK',
  {
    label: string;
    description: string;
    permissions: ModulePermissionInput[];
  }
> = {
  SENIOR_RECEPTIONIST: {
    label: 'Senior Receptionist (Full OPD + Timings)',
    description: 'Queue, walk-in patients, cash/online billing, WhatsApp, doctor status & shift timings.',
    permissions: [
      { moduleKey: 'OPD_QUEUE', canRead: true, canCreate: true, canUpdate: true, canDelete: true },
      { moduleKey: 'PATIENT_MASTER', canRead: true, canCreate: true, canUpdate: true, canDelete: false },
      { moduleKey: 'OPD_BILLING', canRead: true, canCreate: true, canUpdate: true, canDelete: false },
      { moduleKey: 'WHATSAPP_QR', canRead: true, canCreate: true, canUpdate: true, canDelete: false },
      { moduleKey: 'SETTINGS', canRead: true, canCreate: false, canUpdate: true, canDelete: false },
    ],
  },
  FRONT_DESK: {
    label: 'Front Desk (Queue & Walk-in Only)',
    description: 'Manage OPD queue, register walk-ins, collect consultation fee & send WhatsApp.',
    permissions: [
      { moduleKey: 'OPD_QUEUE', canRead: true, canCreate: true, canUpdate: true, canDelete: false },
      { moduleKey: 'PATIENT_MASTER', canRead: true, canCreate: true, canUpdate: false, canDelete: false },
      { moduleKey: 'OPD_BILLING', canRead: true, canCreate: true, canUpdate: false, canDelete: false },
      { moduleKey: 'WHATSAPP_QR', canRead: true, canCreate: true, canUpdate: false, canDelete: false },
      { moduleKey: 'SETTINGS', canRead: false, canCreate: false, canUpdate: false, canDelete: false },
    ],
  },
  BILLING_DESK: {
    label: 'Billing & Cash Counter',
    description: 'View queue, collect cash/UPI payments, and print branded invoices.',
    permissions: [
      { moduleKey: 'OPD_QUEUE', canRead: true, canCreate: false, canUpdate: false, canDelete: false },
      { moduleKey: 'PATIENT_MASTER', canRead: true, canCreate: false, canUpdate: false, canDelete: false },
      { moduleKey: 'OPD_BILLING', canRead: true, canCreate: true, canUpdate: true, canDelete: false },
      { moduleKey: 'WHATSAPP_QR', canRead: true, canCreate: true, canUpdate: false, canDelete: false },
      { moduleKey: 'SETTINGS', canRead: false, canCreate: false, canUpdate: false, canDelete: false },
    ],
  },
};

export interface ShiftTimingSlot {
  start: string;
  end: string;
  enabled: boolean;
}

export type ShiftTimingsMap = Record<'Morning' | 'Evening', ShiftTimingSlot>;

export const DEFAULT_SHIFT_TIMINGS: ShiftTimingsMap = {
  Morning: { start: '09:30', end: '13:30', enabled: true },
  Evening: { start: '17:30', end: '20:30', enabled: true },
};

function fmtTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatOpdHoursFromShifts(shifts: Partial<ShiftTimingsMap> | null | undefined): string {
  const merged = { ...DEFAULT_SHIFT_TIMINGS, ...(shifts ?? {}) };
  const parts: string[] = [];
  if (merged.Morning?.enabled) {
    parts.push(`Morning ${fmtTime12h(merged.Morning.start)} - ${fmtTime12h(merged.Morning.end)}`);
  }
  if (merged.Evening?.enabled) {
    parts.push(`Evening ${fmtTime12h(merged.Evening.start)} - ${fmtTime12h(merged.Evening.end)}`);
  }
  return parts.join(' · ') || 'OPD Closed';
}

export function buildDefaultRolePermissions(clinicId: string) {
  const rows: Array<{
    clinicId: string;
    role: UserRole;
    moduleKey: ModuleKey;
    canRead: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
  }> = [];

  const roles: UserRole[] = ['CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST'];

  for (const role of roles) {
    for (const mod of MODULE_CATALOG) {
      if (role === 'CLINIC_ADMIN') {
        rows.push({
          clinicId,
          role,
          moduleKey: mod.key,
          canRead: true,
          canCreate: true,
          canUpdate: true,
          canDelete: true,
        });
      } else if (role === 'DOCTOR') {
        rows.push({
          clinicId,
          role,
          moduleKey: mod.key,
          canRead: ['OPD_QUEUE', 'PATIENT_MASTER', 'OPD_BILLING'].includes(mod.key),
          canCreate: false,
          canUpdate: mod.key === 'OPD_QUEUE',
          canDelete: false,
        });
      } else if (role === 'RECEPTIONIST') {
        const frontDesk = ['OPD_QUEUE', 'PATIENT_MASTER', 'OPD_BILLING', 'WHATSAPP_QR'].includes(mod.key);
        rows.push({
          clinicId,
          role,
          moduleKey: mod.key,
          canRead: frontDesk || mod.key === 'SETTINGS',
          canCreate: frontDesk,
          canUpdate: frontDesk || mod.key === 'SETTINGS',
          canDelete: false,
        });
      }
    }
  }

  return rows;
}

export function isClinicPaused(
  clinic: { status: string; renewsAt: Date | string; graceDays: number },
  nowMs = Date.now()
): boolean {
  if (clinic.status === 'SUSPENDED') return true;
  const renewDate = typeof clinic.renewsAt === 'string' ? new Date(clinic.renewsAt) : clinic.renewsAt;
  const graceEnd = renewDate.getTime() + clinic.graceDays * 86_400_000;
  return Number.isFinite(graceEnd) && nowMs > graceEnd;
}

export function padToken(n: number): string {
  return String(n).padStart(3, '0');
}

export function formatInvoiceNo(
  clinicName: string,
  dateKey: string,
  patientMrn: string,
  seq = 1
): string {
  const prefix =
    String(clinicName || 'HMS')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'HMS';
  const compactDate = String(dateKey || '').replace(/-/g, '') || new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const patientNo = String(patientMrn || '00000').replace(/^MRN-?/i, '').replace(/[^a-zA-Z0-9]/g, '') || '00000';
  return seq > 1
    ? `${prefix}-${compactDate}-${patientNo}-${seq}`
    : `${prefix}-${compactDate}-${patientNo}`;
}

export function normalizePhone10(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidPhone10(raw: string): boolean {
  const digits = normalizePhone10(raw);
  return /^[0-9]{10}$/.test(digits) && !/^(\d)\1{9}$/.test(digits);
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(raw || '').trim());
}

export function isValidUpiId(raw: string): boolean {
  const v = String(raw || '').trim();
  return v === '' || /^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(v);
}

export function isValidSlug(raw: string): boolean {
  return /^[a-z0-9-]{2,40}$/.test(String(raw || '').trim());
}

export function sanitizeDigits(raw: string, maxLen = 10): string {
  return String(raw || '').replace(/\D/g, '').slice(0, maxLen);
}

export function isValidPaymentRef(method: 'UPI' | 'CARD' | 'CASH', raw: string): boolean {
  const v = String(raw || '').trim();
  if (method === 'CASH') return true;
  if (method === 'UPI') {
    // 12-digit UTR, alphanumeric txn ref (8-35 chars), or payer UPI ID (name@bank)
    return /^\d{12}$/.test(v) || /^[A-Za-z0-9._-]{8,35}$/.test(v) || /^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(v);
  }
  // CARD: 4-16 alphanumeric approval / last-4 reference
  return /^[A-Za-z0-9]{4,16}$/.test(v);
}

export function todayKey(timeZone = 'Asia/Kolkata'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

export function computeAvgMins(
  tokens: Array<{ status: string; calledAt: Date | null; doneAt: Date | null }>,
  defaultMins = 10
): number {
  const durations = tokens
    .filter((t) => t.status === 'DONE' && t.calledAt && t.doneAt && t.doneAt > t.calledAt)
    .map((t) => (t.doneAt!.getTime() - t.calledAt!.getTime()) / 60_000)
    .filter((m) => m >= 1 && m <= 90);
  if (durations.length < 3) return Math.max(2, defaultMins || 10);
  const recent = durations.slice(-12);
  return Math.max(2, Math.round(recent.reduce((a, b) => a + b, 0) / recent.length));
}
