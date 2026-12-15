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

// These three names are the only plan names the product uses.
// They must match the plan list in firestore.rules exactly, or writes are refused.
export const PLAN_LIMITS = {
  Basic: 100,
  Pro: 200,
  Ultra: 300
};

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
