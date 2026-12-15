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
    dailyTokenCap: 50,
    defaultModules: ['OPD_QUEUE', 'PATIENT_MASTER', 'OPD_BILLING'],
  },
  PRO: {
    priceMonthlyInr: 5999,
    maxDoctors: 2,
    dailyTokenCap: 150,
    defaultModules: ['OPD_QUEUE', 'PATIENT_MASTER', 'EMR_CONSULTATION', 'OPD_BILLING'],
  },
  ULTRA: {
    priceMonthlyInr: 14999,
    maxDoctors: 4,
    dailyTokenCap: 300,
    defaultModules: [
      'OPD_QUEUE',
      'PATIENT_MASTER',
      'EMR_CONSULTATION',
      'OPD_BILLING',
      'WHATSAPP_QR',
      'LAB_LIS',
      'PHARMACY',
    ],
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
    erpDomain: 'Healthcare · Patient Appointment',
    description: '5-second walk-in tokens, doctor availability, live calling.',
    href: '/app/desk',
    v1Implemented: true,
  },
  {
    key: 'EMR_CONSULTATION',
    label: 'Doctor Console & e-Rx',
    erpDomain: 'Healthcare · Patient Encounter',
    description: 'Vitals, SOAP notes, diagnosis, and 1-click e-Prescription.',
    href: '/app/doctor',
    v1Implemented: true,
  },
  {
    key: 'PATIENT_MASTER',
    label: 'Patient Master',
    erpDomain: 'Healthcare · Patient',
    description: 'Phone-deduplicated MRN registry and visit timeline.',
    href: '/app/patients',
    v1Implemented: true,
  },
  {
    key: 'OPD_BILLING',
    label: 'OPD Billing & UPI',
    erpDomain: 'Accounts · Sales Invoice',
    description: 'Consultation & procedure invoices with UPI/Cash/Card.',
    href: '/app/billing',
    v1Implemented: true,
  },
  {
    key: 'WHATSAPP_QR',
    label: 'WhatsApp & QR Self-Book',
    erpDomain: 'Integrations · Messaging',
    description: 'Public QR token booking & Meta WhatsApp Cloud API bot.',
    href: '/app/settings',
    v1Implemented: true,
  },
  {
    key: 'LAB_LIS',
    label: 'Lab Orders (LIS)',
    erpDomain: 'Healthcare · Lab Test',
    description: 'Diagnostic test orders, sample collection, and reports.',
    href: '/app/lab',
    v1Implemented: true,
  },
  {
    key: 'PHARMACY',
    label: 'Pharmacy & Stock',
    erpDomain: 'Stock · Medication Dispense',
    description: 'Dispensing linked to e-Rx and batch inventory.',
    href: '/app/pharmacy',
    v1Implemented: true,
  },
  {
    key: 'IPD_WARDS',
    label: 'IPD & Bed Management',
    erpDomain: 'Healthcare · Inpatient Record',
    description: 'Admissions, wards, and bed occupancy (v2 module).',
    href: '/app/settings',
    v1Implemented: false,
  },
];

export type PermissionAction = 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete';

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

  const roles: UserRole[] = ['CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECH'];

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
        const clinical = ['OPD_QUEUE', 'PATIENT_MASTER', 'EMR_CONSULTATION', 'LAB_LIS'].includes(mod.key);
        rows.push({
          clinicId,
          role,
          moduleKey: mod.key,
          canRead: clinical || mod.key === 'OPD_BILLING',
          canCreate: ['EMR_CONSULTATION', 'LAB_LIS'].includes(mod.key),
          canUpdate: ['OPD_QUEUE', 'EMR_CONSULTATION', 'PATIENT_MASTER'].includes(mod.key),
          canDelete: false,
        });
      } else if (role === 'RECEPTIONIST') {
        const frontDesk = ['OPD_QUEUE', 'PATIENT_MASTER', 'OPD_BILLING', 'WHATSAPP_QR'].includes(mod.key);
        rows.push({
          clinicId,
          role,
          moduleKey: mod.key,
          canRead: frontDesk,
          canCreate: frontDesk,
          canUpdate: frontDesk,
          canDelete: false,
        });
      } else if (role === 'PHARMACIST') {
        rows.push({
          clinicId,
          role,
          moduleKey: mod.key,
          canRead: ['PHARMACY', 'EMR_CONSULTATION', 'PATIENT_MASTER'].includes(mod.key),
          canCreate: mod.key === 'PHARMACY',
          canUpdate: mod.key === 'PHARMACY',
          canDelete: false,
        });
      } else if (role === 'LAB_TECH') {
        rows.push({
          clinicId,
          role,
          moduleKey: mod.key,
          canRead: ['LAB_LIS', 'PATIENT_MASTER'].includes(mod.key),
          canCreate: mod.key === 'LAB_LIS',
          canUpdate: mod.key === 'LAB_LIS',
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

export function normalizePhone10(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidPhone10(raw: string): boolean {
  return /^[0-9]{10}$/.test(normalizePhone10(raw));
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
