import { APP_CONFIG } from '../config.js';

const LOCKOUT_KEY = 'qf.loginLock';
const DEMO_KEY = 'qf.demo.v1';

// Each plan has its own demo world, so three links can be opened side by side without
// sharing state: ?demo=basic, ?demo=pro, ?demo=ultra (plain ?demo=1 is Pro).
export function demoProfile() {
  try {
    const v = new URLSearchParams(location.search).get('demo') || '';
    return ['basic', 'pro', 'ultra'].includes(v) ? v : 'pro';
  } catch (_) { return 'pro'; }
}
function demoKey() { return DEMO_KEY + '::' + demoProfile(); }
const DEMO_USER_KEY = 'qf.demo.user';
const CHANNEL_NAME = 'qf-live-sync';
const PROVISION_APP = 'qf-provisioner';

// Readable first password for a new clinic login: easy to read out on the phone,
// long enough for Firebase.
export function generatePassword() {
  const words = ['amber', 'bridge', 'cedar', 'delta', 'ember', 'falcon', 'garden', 'harbor',
    'indigo', 'juniper', 'kettle', 'lumen', 'maple', 'nectar', 'onyx', 'pepper',
    'quartz', 'river', 'summit', 'tulip', 'umber', 'velvet', 'willow', 'yonder'];
  const pick = () => words[Math.floor(Math.random() * words.length)];
  return `${pick()}-${pick()}-${1000 + Math.floor(Math.random() * 9000)}`;
}

export const isFirebaseConfigured = () =>
  Boolean(APP_CONFIG.firebase && APP_CONFIG.firebase.apiKey && APP_CONFIG.firebase.projectId);

export function padToken(n) {
  return String(n).padStart(3, '0');
}

export function todayKey(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch (_) {}
  return new Date().toISOString().slice(0, 10);
}

export function computeAvgMins(patients, defaultMins = 10) {
  const durations = (patients || [])
    .filter(p => p.status === 'done' && p.calledAt && p.doneAt && p.doneAt > p.calledAt)
    .map(p => (p.doneAt - p.calledAt) / 60000)
    .filter(m => m >= 1 && m <= 90);
  if (durations.length < 3) return Math.max(2, Number(defaultMins) || 10);
  const recent = durations.slice(-12);
  return Math.max(2, Math.round(recent.reduce((a, b) => a + b, 0) / recent.length));
}

export function buildPublicBoard(clinic, doctor, shift, dateKey, queue) {
  const patients = Array.isArray(queue.patients) ? queue.patients : [];
  const serving = patients.find(p => p.status === 'serving');
  const waitingCount = patients.filter(p => p.status === 'waiting').length;
  const seenToday = patients.filter(p => p.status === 'done').length;
  const avgWaitMin = computeAvgMins(patients, doctor?.defaultMins || 10);

  return {
    clinicId: clinic.id,
    clinicName: clinic.name,
    clinicLogo: clinic.logoUrl || '',
    clinicPhone: clinic.phone || '',
    opdHours: clinic.opdHours || '',
    doctorId: doctor.id,
    doctorName: doctor.name,
    specialty: doctor.specialty || '',
    shift,
    date: dateKey,
    doctorState: queue.doctorState || 'in',
    doctorBackAt: queue.doctorBackAt || null,
    servingToken: serving ? serving.token : null,
    waitingCount,
    seenToday,
    avgWaitMin,
    updatedAt: Date.now(),
    // Privacy: only token number, status, and language — never names or phones
    tokens: patients.map(p => ({ t: p.token, s: p.status, l: p.lang || 'en' }))
  };
}

export function buildWhatsAppUrl(countryCode, phone, message) {
  const cc = String(countryCode || '').replace(/\D/g, '');
  const local = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  const full = local.startsWith(cc) && local.length > 10 ? local : cc + local;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

export function getPatientTrackUrl(clinicId, doctorId, token, lang = 'en', dateKey = '') {
  const base = new URL('patient.html', window.location.href);
  base.searchParams.set('c', clinicId);
  base.searchParams.set('d', doctorId);
  if (token) base.searchParams.set('t', String(token));
  if (lang) base.searchParams.set('l', lang);
  // The day the token belongs to. Without it an old link would open today's queue and,
  // because token numbers restart every day, could show another patient's turn as yours.
  if (dateKey) base.searchParams.set('dt', String(dateKey));
  try {
    const d = new URLSearchParams(window.location.search).get('demo');
    if (d) base.searchParams.set('demo', d);
  } catch (_) {}
  return base.toString();
}

/* ---------- Login Lockout (5 failed attempts -> 5 min cooldown) ---------- */
export function getLockoutState() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCKOUT_KEY) || '{}');
    if (raw.until && Date.now() < raw.until) {
      return { locked: true, remainingSec: Math.ceil((raw.until - Date.now()) / 1000) };
    }
    return { locked: false, attempts: raw.attempts || 0 };
  } catch (_) {
    return { locked: false, attempts: 0 };
  }
}

export function recordFailedLogin() {
  const cur = getLockoutState();
  const attempts = (cur.attempts || 0) + 1;
  const payload = attempts >= 5
    ? { attempts: 0, until: Date.now() + 5 * 60 * 1000 }
    : { attempts, until: 0 };
  try { localStorage.setItem(LOCKOUT_KEY, JSON.stringify(payload)); } catch (_) {}
  return payload.until ? { locked: true, remainingSec: 300 } : { locked: false, attempts };
}

export function clearLoginLockout() {
  try { localStorage.removeItem(LOCKOUT_KEY); } catch (_) {}
}

/* ---------- Demo Seed Data (used only when Firebase is not configured yet) ---------- */
const INDIAN_NAMES = [
  'Ramesh Patil', 'Sunita Deshmukh', 'Aarav Kulkarni', 'Fatima Sheikh', 'Ganesh Naik',
  'Priya Menon', 'Imran Qureshi', 'Lakshmi Hegde', 'Vijay Jadhav', 'Anita Joshi',
  'Suresh Gowda', 'Neha Kamble', 'Rahul Shetty', 'Zoya Ansari', 'Manjunath Rao',
  'Kavita Pawar', 'Deepak Chavan', 'Asha Biradar', 'Naveen Reddy', 'Shabana Begum',
  'Prakash Salunke', 'Rekha Nair', 'Yusuf Khan', 'Meenakshi Iyer', 'Santosh Bhat',
  'Farida Shaikh', 'Girish Hosur', 'Anjali More', 'Basavaraj Patil', 'Nasreen Fatima'
];
const LANGS = ['en', 'hi', 'kn', 'mr', 'ur'];

const DEMO_PROFILES = {
  basic: {
    clinicId: 'sharma-clinic',
    name: 'Sharma Clinic',
    phone: '+91 98450 22110',
    opdHours: '9:30 AM - 1:30 PM \u00b7 5:30 PM - 8:30 PM',
    plan: 'Basic',
    ownerEmail: 'demo@sharmaclinic.example',
    staffEmails: ['reception@sharmaclinic.example'],
    doctors: [
      { id: 'dr-sharma', name: 'Dr. Rakesh Sharma', specialty: 'General Physician', defaultMins: 12, shifts: ['Morning', 'Evening'] }
    ],
    perShift: 11,
    doneShare: 0.35
  },
  pro: {
    clinicId: 'nirmal-clinic',
    name: 'Nirmal Multispeciality Clinic',
    phone: '+91 98450 33220',
    opdHours: '9:00 AM - 1:00 PM \u00b7 5:00 PM - 8:30 PM',
    plan: 'Pro',
    ownerEmail: 'demo@nirmalclinic.example',
    staffEmails: ['reception@nirmalclinic.example'],
    doctors: [
      { id: 'dr-deshpande', name: 'Dr. Anjali Deshpande', specialty: 'General Medicine', defaultMins: 10, shifts: ['Morning', 'Evening'] },
      { id: 'dr-rao', name: 'Dr. Vikram Rao', specialty: 'Orthopaedics', defaultMins: 12, shifts: ['Morning', 'Evening'] }
    ],
    perShift: 22,
    doneShare: 0.3
  },
  ultra: {
    clinicId: 'sanjeevani-hospital',
    name: 'Sanjeevani Hospital',
    phone: '+91 98450 77880',
    opdHours: '8:30 AM - 1:30 PM \u00b7 4:30 PM - 9:00 PM',
    plan: 'Ultra',
    ownerEmail: 'demo@sanjeevanihospital.example',
    staffEmails: ['reception@sanjeevanihospital.example'],
    doctors: [
      { id: 'dr-iyer', name: 'Dr. Meera Iyer', specialty: 'General Medicine', defaultMins: 8, shifts: ['Morning', 'Evening'] },
      { id: 'dr-nair', name: 'Dr. Arjun Nair', specialty: 'Cardiology', defaultMins: 12, shifts: ['Morning', 'Evening'] },
      { id: 'dr-qureshi', name: 'Dr. Farhan Qureshi', specialty: 'Orthopaedics', defaultMins: 10, shifts: ['Morning', 'Evening'] },
      { id: 'dr-kulkarni', name: 'Dr. Sneha Kulkarni', specialty: 'Paediatrics', defaultMins: 9, shifts: ['Morning', 'Evening'] }
    ],
    perShift: 30,
    doneShare: 0.35
  }
};

function makePatients(prefix, count, seedBase, doneShare) {
  const now = Date.now();
  const out = [];
  for (let i = 0; i < count; i++) {
    const token = i + 1;
    const name = INDIAN_NAMES[(seedBase + i) % INDIAN_NAMES.length];
    const phone = '98' + String(45000000 + ((seedBase * 977 + i * 613) % 999999)).slice(0, 8);
    const done = token <= Math.round(count * doneShare);
    const serving = !done && token === Math.round(count * doneShare) + 1;
    out.push({
      id: prefix + token,
      token,
      name,
      phone,
      countryCode: '91',
      lang: LANGS[(seedBase + i) % LANGS.length],
      status: done ? 'done' : (serving ? 'serving' : 'waiting'),
      addedAt: now - (count - i) * 6 * 60000,
      calledAt: done || serving ? now - (count - i) * 4 * 60000 : null,
      doneAt: done ? now - (count - i) * 3 * 60000 : null,
      followUpDate: ''
    });
  }
  return out;
}

function seedDemoData() {
  const profile = DEMO_PROFILES[demoProfile()] || DEMO_PROFILES.pro;
  const today = todayKey('Asia/Kolkata');
  const now = Date.now();
  const clinic = {
    id: profile.clinicId,
    name: profile.name,
    logoUrl: '',
    phone: profile.phone,
    countryCode: '91',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    opdHours: profile.opdHours,
    plan: profile.plan,
    billing: 'monthly',
    status: 'active',
    planStartedAt: today,
    renewsAt: new Date(now + 30 * 86400000).toISOString().slice(0, 10),
    ownerEmail: profile.ownerEmail,
    staffEmails: profile.staffEmails.slice(),
    doctors: profile.doctors.map(d => ({ ...d, shifts: d.shifts.slice() }))
  };

  const clinics = { [clinic.id]: clinic };
  const queues = {};
  const publicQueues = {};

  profile.doctors.forEach((doc, di) => {
    ['Morning', 'Evening'].forEach((shift, si) => {
      const count = Math.max(3, Math.round(profile.perShift * (shift === 'Morning' ? 1 : 0.75)));
      const patients = makePatients(`${doc.id}-${shift[0].toLowerCase()}-`, count, di * 7 + si * 3 + 1, profile.doneShare);
      const queueObj = { doctorState: 'in', doctorBackAt: null, nextToken: count + 1, patients };
      queues[`${clinic.id}::${doc.id}_${today}_${shift}`] = queueObj;
      if (shift === 'Evening') {
        publicQueues[`${clinic.id}_${doc.id}`] = buildPublicBoard(clinic, doc, shift, today, queueObj);
      }
    });
  });

  return { clinics, queues, publicQueues };
}

function readDemo() {
  try {
    const raw = localStorage.getItem(demoKey());
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  const seeded = seedDemoData();
  writeDemo(seeded);
  return seeded;
}

function writeDemo(state) {
  try { localStorage.setItem(demoKey(), JSON.stringify(state)); } catch (_) {}
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type: 'sync', ts: Date.now() });
    ch.close();
  } catch (_) {}
}

/* ---------- Unified Store ---------- */
let fb = null;

async function initFirebase() {
  if (fb) return fb;
  const [appMod, fsMod, authMod] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js'),
    import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js')
  ]);
  const app = appMod.initializeApp(APP_CONFIG.firebase);
  let db;
  try {
    db = fsMod.initializeFirestore(app, {
      localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() })
    });
  } catch (_) {
    db = fsMod.getFirestore(app);
  }
  const auth = authMod.getAuth(app);
  fb = { app, db, auth, fsMod, authMod };
  return fb;
}

// Rules allow listing clinics only for the super admin, so a 1-doc list is the check.
async function probeSuperAdmin() {
  try {
    const { db, fsMod } = await initFirebase();
    await fsMod.getDocs(fsMod.query(fsMod.collection(db, 'clinics'), fsMod.limit(1)));
    return true;
  } catch (_) {
    return false;
  }
}

export const Store = {
  isDemo() {
    const params = new URLSearchParams(window.location.search);
    const d = params.get('demo');
    return !isFirebaseConfigured() || d === '1' || ['basic', 'pro', 'ultra'].includes(d);
  },

  async onAuth(cb) {
    if (this.isDemo()) {
      const saved = sessionStorage.getItem(DEMO_USER_KEY);
      cb(saved ? JSON.parse(saved) : null);
      return () => {};
    }
    const { auth, authMod } = await initFirebase();
    return authMod.onAuthStateChanged(auth, async user => {
      if (!user) return cb(null);
      const tokenRes = await user.getIdTokenResult();
      const claims = tokenRes.claims || {};
      const isSuper = claims.superAdmin === true ||
        (APP_CONFIG.superAdminEmails || []).includes(user.email) ||
        await probeSuperAdmin();
      cb({
        uid: user.uid,
        email: user.email,
        clinicId: claims.clinicId || null,
        isSuperAdmin: isSuper
      });
    });
  },

  async signIn(email, password) {
    const lock = getLockoutState();
    if (lock.locked) {
      throw new Error(`Too many wrong attempts. Try again in ${Math.ceil(lock.remainingSec / 60)} min.`);
    }
    if (this.isDemo()) {
      const prof = DEMO_PROFILES[demoProfile()] || DEMO_PROFILES.pro;
      const user = {
        uid: 'demo-user',
        email: email || prof.ownerEmail,
        clinicId: prof.clinicId,
        isSuperAdmin: true
      };
      sessionStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
      clearLoginLockout();
      return user;
    }
    try {
      const { auth, authMod } = await initFirebase();
      const cred = await authMod.signInWithEmailAndPassword(auth, email, password);
      clearLoginLockout();
      const tokenRes = await cred.user.getIdTokenResult();
      const claims = tokenRes.claims || {};
      return {
        uid: cred.user.uid,
        email: cred.user.email,
        clinicId: claims.clinicId || null,
        isSuperAdmin: claims.superAdmin === true ||
          (APP_CONFIG.superAdminEmails || []).includes(cred.user.email) ||
          await probeSuperAdmin()
      };
    } catch (err) {
      const res = recordFailedLogin();
      if (res.locked) {
        throw new Error('Account locked for 5 minutes after 5 failed attempts.');
      }
      throw new Error('Wrong email or password.');
    }
  },

  async signOut() {
    if (this.isDemo()) {
      sessionStorage.removeItem(DEMO_USER_KEY);
      return;
    }
    const { auth, authMod } = await initFirebase();
    await authMod.signOut(auth);
  },

  async listClinics() {
    if (this.isDemo()) {
      return Object.values(readDemo().clinics);
    }
    const { db, fsMod } = await initFirebase();
    const snap = await fsMod.getDocs(fsMod.collection(db, 'clinics'));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  },

  async getMyClinic(user) {
    if (!user) return null;
    if (this.isDemo()) {
      const all = Object.values(readDemo().clinics);
      return all.find(c => c.id === user.clinicId || c.ownerEmail === user.email || (c.staffEmails || []).includes(user.email)) || all[0] || null;
    }
    const { db, fsMod } = await initFirebase();
    if (user.clinicId) {
      const snap = await fsMod.getDoc(fsMod.doc(db, 'clinics', user.clinicId));
      if (snap.exists()) return { id: snap.id, ...snap.data() };
    }
    if (user.email) {
      const qOwner = fsMod.query(fsMod.collection(db, 'clinics'), fsMod.where('ownerEmail', '==', user.email), fsMod.limit(1));
      const sOwner = await fsMod.getDocs(qOwner);
      if (!sOwner.empty) return { id: sOwner.docs[0].id, ...sOwner.docs[0].data() };

      const qStaff = fsMod.query(fsMod.collection(db, 'clinics'), fsMod.where('staffEmails', 'array-contains', user.email), fsMod.limit(1));
      const sStaff = await fsMod.getDocs(qStaff);
      if (!sStaff.empty) return { id: sStaff.docs[0].id, ...sStaff.docs[0].data() };
    }
    // Super Admin with no clinic of their own: if the project holds exactly one clinic,
    // open that one instead of showing an empty screen.
    if (user.isSuperAdmin) {
      try {
        const snap = await fsMod.getDocs(fsMod.query(fsMod.collection(db, 'clinics'), fsMod.limit(2)));
        if (snap.size === 1) return { id: snap.docs[0].id, ...snap.docs[0].data() };
      } catch (_) {}
    }
    return null;
  },

  async subscribeMyClinic(clinicId, onData) {
    if (this.isDemo()) {
      const emit = () => onData(readDemo().clinics[clinicId] || null);
      emit();
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = emit;
      const onStorage = e => { if (e.key === demoKey()) emit(); };
      window.addEventListener('storage', onStorage);
      return () => { ch.close(); window.removeEventListener('storage', onStorage); };
    }
    const { db, fsMod } = await initFirebase();
    return fsMod.onSnapshot(fsMod.doc(db, 'clinics', clinicId), snap => {
      onData(snap.exists() ? { id: snap.id, ...snap.data() } : null);
    });
  },

  async getClinic(clinicId) {
    if (this.isDemo()) {
      const state = readDemo();
      return state.clinics[clinicId] || Object.values(state.clinics)[0] || null;
    }
    const { db, fsMod } = await initFirebase();
    const snap = await fsMod.getDoc(fsMod.doc(db, 'clinics', clinicId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  },

  // A clinic owner sends their paid details from the pricing page. The request lands in
  // the Super Admin portal as "paid, awaiting confirmation"; nobody is charged here.
  async submitPaymentRequest(req) {
    const doc = {
      clinicName: String(req.clinicName || '').trim().slice(0, 120),
      ownerName: String(req.ownerName || req.doctorName || '').trim().slice(0, 120),
      phone: String(req.phone || '').replace(/\D/g, '').slice(0, 15),
      email: String(req.email || '').trim().toLowerCase().slice(0, 254),
      plan: ['Basic', 'Pro', 'Ultra'].includes(req.plan) ? req.plan : 'Basic',
      amount: Number(req.amount) || 0,
      billing: req.billing === 'yearly' ? 'yearly' : 'monthly',
      reference: String(req.reference || '').trim().slice(0, 40),
      status: 'details_received',
      createdAt: Date.now()
    };
    if (this.isDemo()) {
      const state = readDemo();
      state.requests = state.requests || {};
      state.requests['req_' + doc.createdAt] = doc;
      writeDemo(state);
      return 'req_' + doc.createdAt;
    }
    const { db, fsMod } = await initFirebase();
    const ref = await fsMod.addDoc(fsMod.collection(db, 'requests'), doc);
    return ref.id;
  },

  // The owner taps "I have paid" with their reference. This only moves the request to
  // paid; nothing is ever marked paid by the system, and the Super Admin still confirms.
  async markRequestPaid(requestId, reference) {
    const ref = String(reference || '').trim().slice(0, 40);
    if (this.isDemo()) {
      const state = readDemo();
      if (state.requests && state.requests[requestId]) {
        state.requests[requestId].status = 'paid';
        state.requests[requestId].reference = ref;
        state.requests[requestId].paidAt = Date.now();
      }
      writeDemo(state);
      return;
    }
    const { db, fsMod } = await initFirebase();
    await fsMod.updateDoc(fsMod.doc(db, 'requests', requestId), {
      status: 'paid',
      reference: ref,
      paidAt: Date.now()
    });
  },

  async cancelPaymentRequest(requestId) {
    if (this.isDemo()) {
      const state = readDemo();
      if (state.requests && state.requests[requestId]) state.requests[requestId].status = 'cancelled';
      writeDemo(state);
      return;
    }
    const { db, fsMod } = await initFirebase();
    await fsMod.updateDoc(fsMod.doc(db, 'requests', requestId), {
      status: 'cancelled',
      cancelledAt: Date.now()
    });
  },

  async listPaymentRequests() {
    if (this.isDemo()) {
      const state = readDemo();
      return Object.entries(state.requests || {}).map(([id, r]) => ({ id, ...r }))
        .sort((a, b) => b.createdAt - a.createdAt);
    }
    const { db, fsMod } = await initFirebase();
    const snap = await fsMod.getDocs(fsMod.collection(db, 'requests'));
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  },

  // One tap in Super Admin: create the clinic login, write the clinic record, mark the
  // request confirmed. The browser creates the login with the public web key (a second
  // Firebase app, so the admin's own session is untouched); no server key needed.
  async confirmPaymentRequest(request, clinic, password) {
    const email = String(request.email || '').trim().toLowerCase();
    if (this.isDemo()) {
      const state = readDemo();
      state.clinics[clinic.id] = clinic;
      state.requests = state.requests || {};
      if (state.requests[request.id]) state.requests[request.id].status = 'confirmed';
      writeDemo(state);
      return { uid: 'demo-owner', email };
    }

    const appMod = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js');
    const authMod = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
    await initFirebase();

    let secondary;
    try {
      secondary = appMod.getApp(PROVISION_APP);
    } catch (_) {
      secondary = appMod.initializeApp(APP_CONFIG.firebase, PROVISION_APP);
    }
    const secondaryAuth = authMod.getAuth(secondary);

    let cred;
    try {
      cred = await authMod.createUserWithEmailAndPassword(secondaryAuth, email, password);
    } catch (err) {
      const code = String((err && err.code) || '');
      if (code.includes('email-already-in-use')) {
        throw new Error('That email already has a login. Use another email, or reset that account first.');
      }
      if (code.includes('weak-password')) throw new Error('Password is too weak. Use 6 characters or more.');
      if (code.includes('invalid-email')) throw new Error('That email does not look right.');
      throw new Error('Could not create the login: ' + ((err && err.message) || code));
    }

    try {
      await this.saveClinic(clinic);
      const { db, fsMod } = await initFirebase();
      await fsMod.updateDoc(fsMod.doc(db, 'requests', request.id), {
        status: 'confirmed',
        confirmedAt: Date.now(),
        clinicId: clinic.id
      });
      return { uid: cred.user.uid, email };
    } catch (err) {
      try { await authMod.deleteUser(cred.user); } catch (_) {}
      throw new Error('Login made but the clinic record failed: ' + ((err && err.message) || 'permission denied'));
    } finally {
      try { await authMod.signOut(secondaryAuth); } catch (_) {}
    }
  },

  async saveClinic(clinic) {
    if (this.isDemo()) {
      const state = readDemo();
      state.clinics[clinic.id] = clinic;
      writeDemo(state);
      return;
    }
    const { db, fsMod } = await initFirebase();
    await fsMod.setDoc(fsMod.doc(db, 'clinics', clinic.id), clinic, { merge: true });
  },

  // Small public record of the subscription state, so the patient page can tell when a
  // clinic is paused without being able to read the clinic document itself.
  async saveClinicStatus(clinic) {
    const doc = {
      name: String(clinic.name || '').slice(0, 120),
      plan: ['Basic', 'Pro', 'Ultra'].includes(clinic.plan) ? clinic.plan : 'Basic',
      status: clinic.status === 'suspended' ? 'suspended' : 'active',
      renewsAt: String(clinic.renewsAt || '').slice(0, 10),
      updatedAt: Date.now()
    };
    if (this.isDemo()) {
      const state = readDemo();
      state.clinicStatus = state.clinicStatus || {};
      state.clinicStatus[clinic.id] = doc;
      writeDemo(state);
      return;
    }
    const { db, fsMod } = await initFirebase();
    await fsMod.setDoc(fsMod.doc(db, 'clinicStatus', clinic.id), doc);
  },

  async getClinicStatus(clinicId) {
    if (this.isDemo()) {
      const state = readDemo();
      return (state.clinicStatus || {})[clinicId] || null;
    }
    const { db, fsMod } = await initFirebase();
    const snap = await fsMod.getDoc(fsMod.doc(db, 'clinicStatus', clinicId));
    return snap.exists() ? snap.data() : null;
  },

  // Hands out the next token for a queue inside a Firestore transaction, so the desk and
  // the WhatsApp bot can never read the same counter and hand out the same number.
  async allocateToken(clinicId, doctorId, dateKey, shift, patient) {
    const queueKey = `${doctorId}_${dateKey}_${shift}`;

    if (this.isDemo()) {
      const state = readDemo();
      const key = `${clinicId}::${queueKey}`;
      const q = state.queues[key] || { doctorState: 'in', doctorBackAt: null, nextToken: 1, patients: [] };
      const pts = q.patients || [];
      const token = Math.max(Number(q.nextToken) || 1, ...pts.map(p => (p.token || 0) + 1), 1);
      const record = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), token, status: 'waiting', addedAt: Date.now(), ...patient };
      q.patients = pts.concat(record);
      q.nextToken = token + 1;
      state.queues[key] = q;
      writeDemo(state);
      return { token, patient: record };
    }

    const { db, fsMod } = await initFirebase();
    const ref = fsMod.doc(db, 'clinics', clinicId, 'queues', queueKey);
    return await fsMod.runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      const q = snap.exists() ? snap.data() : { doctorState: 'in', doctorBackAt: null, nextToken: 1, patients: [] };
      const pts = Array.isArray(q.patients) ? q.patients : [];
      const token = Math.max(Number(q.nextToken) || 1, ...pts.map(p => (p.token || 0) + 1), 1);
      const record = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), token, status: 'waiting', addedAt: Date.now(), ...patient };
      tx.set(ref, { ...q, patients: pts.concat(record), nextToken: token + 1 });
      return { token, patient: record };
    });
  },

  async subscribeQueue(clinicId, doctorId, dateKey, shift, onData) {
    const queueKey = `${doctorId}_${dateKey}_${shift}`;
    const empty = { doctorState: 'in', doctorBackAt: null, nextToken: 1, patients: [] };

    if (this.isDemo()) {
      const emit = () => {
        const state = readDemo();
        onData(state.queues[`${clinicId}::${queueKey}`] || { ...empty, patients: [] });
      };
      emit();
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = emit;
      const onStorage = e => { if (e.key === demoKey()) emit(); };
      window.addEventListener('storage', onStorage);
      return () => { ch.close(); window.removeEventListener('storage', onStorage); };
    }

    const { db, fsMod } = await initFirebase();
    const ref = fsMod.doc(db, 'clinics', clinicId, 'queues', queueKey);
    return fsMod.onSnapshot(ref, snap => {
      onData(snap.exists() ? snap.data() : { ...empty, patients: [] });
    });
  },

  // Every patient this clinic booked on that date, across all doctors and both shifts.
  // The plan cap is a clinic-day number, so one shift finishing its 50 must not hand the
  // next shift a fresh 50. The WhatsApp booking path counts the same way in the worker.
  async countDayPatients(clinicId, dateKey) {
    const isToday = key => key.includes('_' + dateKey + '_');
    if (this.isDemo()) {
      const state = readDemo();
      let total = 0;
      for (const key of Object.keys(state.queues || {})) {
        if (!key.startsWith(clinicId + '::')) continue;
        if (!isToday(key.slice(clinicId.length + 2))) continue;
        total += ((state.queues[key] || {}).patients || []).length;
      }
      return total;
    }
    const { db, fsMod } = await initFirebase();
    const snap = await fsMod.getDocs(fsMod.collection(db, 'clinics', clinicId, 'queues'));
    let total = 0;
    snap.forEach(doc => { if (isToday(doc.id)) total += ((doc.data() || {}).patients || []).length; });
    return total;
  },

  async saveQueue(clinic, doctor, dateKey, shift, queueData) {
    const queueKey = `${doctor.id}_${dateKey}_${shift}`;
    const pub = buildPublicBoard(clinic, doctor, shift, dateKey, queueData);
    const pubId = `${clinic.id}_${doctor.id}`;

    if (this.isDemo()) {
      const state = readDemo();
      state.queues[`${clinic.id}::${queueKey}`] = queueData;
      state.publicQueues[pubId] = pub;
      writeDemo(state);
      return pub;
    }

    const { db, fsMod } = await initFirebase();
    const batch = fsMod.writeBatch(db);
    batch.set(fsMod.doc(db, 'clinics', clinic.id, 'queues', queueKey), queueData);
    batch.set(fsMod.doc(db, 'publicQueues', pubId), pub);
    await batch.commit();
    return pub;
  },

  async subscribePublicBoard(clinicId, doctorId, onData, onStatus) {
    const pubId = `${clinicId}_${doctorId}`;

    if (this.isDemo()) {
      const emit = () => {
        const state = readDemo();
        const doc = state.publicQueues[pubId] || Object.values(state.publicQueues)[0] || null;
        onStatus?.(true);
        onData(doc);
      };
      emit();
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = emit;
      const onStorage = e => { if (e.key === demoKey()) emit(); };
      window.addEventListener('storage', onStorage);
      return () => { ch.close(); window.removeEventListener('storage', onStorage); };
    }

    const { db, fsMod } = await initFirebase();
    const ref = fsMod.doc(db, 'publicQueues', pubId);
    return fsMod.onSnapshot(ref, { includeMetadataChanges: true }, snap => {
      const fresh = !snap.metadata.fromCache;
      if (fresh) onStatus?.(true);
      onData(snap.exists() ? snap.data() : null, fresh);
    }, () => onStatus?.(false));
  }
};
