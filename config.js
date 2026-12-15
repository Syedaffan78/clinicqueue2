/*
 * Central App Configuration — edit this one file to rebrand or connect Firebase.
 * NEVER put private server keys, passwords, or webhook secrets here.
 */
export const APP_CONFIG = {
  brandName: 'QueueFlow Clinic',
  tagline: 'Live OPD Queue Tracker',
  supportEmail: 'support@example.com',

  // Paste your Firebase Web App config here when ready.
  // Leave apiKey empty to run in Live Local Demo Mode (syncs across browser tabs).
  firebase: {
    apiKey: 'AIzaSyAD-W-4Bxu-z5QKAuvVkxonnsjmH__CIBI',
    authDomain: 'queueflow-clinic-app.firebaseapp.com',
    projectId: 'queueflow-clinic-app',
    storageBucket: 'queueflow-clinic-app.firebasestorage.app',
    messagingSenderId: '338084703107',
    appId: '1:338084703107:web:f8f90ab9d46d244d6764b6'
  },

  // Super Admin email allowlist for client UI visibility.
  // Real write protection is enforced in firestore.rules via Firebase Auth custom claims.
  superAdminEmails: [],

  // Optional Cloudflare Worker URL for Pro auto-WhatsApp (leave empty for free wa.me mode).
  workerUrl: ''
};

export const PLAN_LIMITS = {
  Basic: 50,
  Pro: 150,
  Ultra: 300
};

// Doctors a clinic may run on each plan. Ultra has no practical limit.
export const PLAN_MAX_DOCTORS = { Basic: 1, Pro: 2, Ultra: 4 };

// Plans allowed to book appointments from the WhatsApp chat.
export const CHAT_BOOKING_PLANS = ['Ultra'];

// Amount billed per month for each plan. Placeholder amounts until the owner confirms them.
export const PLAN_PRICES = { Basic: 3999, Pro: 5999, Ultra: 14999 };

// Days a clinic keeps working after its renewal date before it pauses itself.
export const GRACE_DAYS = 3;

// Yearly billing is ten months of the monthly price, so two months come free.
export const YEARLY_MONTHS = 12;

export function planAmount(plan, billing) {
  const monthly = PLAN_PRICES[plan] || PLAN_PRICES.Basic;
  return billing === 'yearly' ? monthly * 10 : monthly;
}

export function monthsForBilling(billing) {
  return billing === 'yearly' ? YEARLY_MONTHS : 1;
}

export function billingLabel(billing) {
  return billing === 'yearly' ? 'year' : 'month';
}

/* ---------- Renewal window helpers (dates are YYYY-MM-DD strings) ---------- */

// Adds calendar months without shifting the billing day. Clamps to the end of a short month.
export function addMonths(dateStr, n) {
  const base = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
  const day = base.getDate();
  const first = new Date(base.getFullYear(), base.getMonth() + n, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(day, lastDay));
  const y = first.getFullYear();
  const m = String(first.getMonth() + 1).padStart(2, '0');
  const d = String(first.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Last moment the clinic may still work: end of the renewal date plus the grace days.
export function graceEndsMs(dateStr) {
  if (!dateStr) return 0;
  const t = new Date(dateStr + 'T23:59:59').getTime();
  return Number.isFinite(t) ? t + GRACE_DAYS * 86400000 : 0;
}

// A clinic is paused when an admin paused it, or when its grace days have run out.
export function isClinicPaused(clinic) {
  if (!clinic) return false;
  if (clinic.status === 'suspended') return true;
  const ends = graceEndsMs(clinic.renewsAt);
  return ends > 0 && Date.now() > ends;
}

export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const COUNTRY_CODES = [
  { code: '91', label: 'IN +91' },
  { code: '1', label: 'US/CA +1' },
  { code: '44', label: 'UK +44' },
  { code: '971', label: 'UAE +971' },
  { code: '966', label: 'KSA +966' },
  { code: '61', label: 'AU +61' },
  { code: '65', label: 'SG +65' },
  { code: '60', label: 'MY +60' },
  { code: '49', label: 'DE +49' },
  { code: '33', label: 'FR +33' },
  { code: '34', label: 'ES +34' },
  { code: '27', label: 'ZA +27' },
  { code: '234', label: 'NG +234' },
  { code: '254', label: 'KE +254' },
  { code: '55', label: 'BR +55' },
  { code: '52', label: 'MX +52' },
  { code: '63', label: 'PH +63' },
  { code: '92', label: 'PK +92' },
  { code: '880', label: 'BD +880' }
];
