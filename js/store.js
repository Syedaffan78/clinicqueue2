import { APP_CONFIG } from '../config.js';

const LOCKOUT_KEY = 'qf.loginLock';
const DEMO_KEY = 'qf.demo.v1';
const DEMO_USER_KEY = 'qf.demo.user';
const CHANNEL_NAME = 'qf-live-sync';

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

export function getPatientTrackUrl(clinicId, doctorId, token, lang = 'en') {
  const base = new URL('patient.html', window.location.href);
  base.searchParams.set('c', clinicId);
  base.searchParams.set('d', doctorId);
  if (token) base.searchParams.set('t', String(token));
  if (lang) base.searchParams.set('l', lang);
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
function seedDemoData() {
  const today = todayKey('Europe/London');
  const now = Date.now();
  const clinics = {
    'cedar-health': {
      id: 'cedar-health',
      name: 'Cedar Health Clinic',
      logoUrl: '',
      phone: '+44 20 7946 0192',
      countryCode: '44',
      timezone: 'Europe/London',
      currency: 'GBP',
      opdHours: '9:00 AM - 1:00 PM · 4:00 PM - 7:30 PM',
      plan: 'Pro',
      status: 'active',
      planStartedAt: today,
      renewsAt: new Date(now + 30 * 86400000).toISOString().slice(0, 10),
      ownerEmail: 'demo@cedarhealth.example',
      staffEmails: ['reception@cedarhealth.example'],
      doctors: [
        { id: 'dr-patel', name: 'Dr. Maya Patel', specialty: 'General Physician', defaultMins: 10, shifts: ['Morning', 'Evening'] },
        { id: 'dr-okafor', name: 'Dr. Daniel Okafor', specialty: 'Pediatrics', defaultMins: 12, shifts: ['Morning', 'Evening'] }
      ]
    },
    'al-noor-clinic': {
      id: 'al-noor-clinic',
      name: 'Al-Noor Care Center',
      logoUrl: '',
      phone: '+91 98450 00112',
      countryCode: '91',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      opdHours: '11:00 AM - 2:00 PM · 6:00 PM - 9:00 PM',
      plan: 'Ultra',
      status: 'active',
      planStartedAt: today,
      renewsAt: new Date(now + 30 * 86400000).toISOString().slice(0, 10),
      ownerEmail: 'demo@alnoor.example',
      staffEmails: ['desk@alnoor.example'],
      doctors: [
        { id: 'dr-khan', name: 'Dr. Imran Khan', specialty: 'Internal Medicine', defaultMins: 8, shifts: ['Morning', 'Evening'] }
      ]
    }
  };

  const qKey = `dr-patel_${today}_Morning`;
  const demoPatients = [
    { id: 'p1', token: 1, name: 'Hannah Brooks', phone: '7700900111', countryCode: '44', lang: 'en', status: 'done', addedAt: now - 3600000, calledAt: now - 3000000, doneAt: now - 2400000, followUpDate: '' },
    { id: 'p2', token: 2, name: 'Omar Al-Mansoor', phone: '7700900222', countryCode: '44', lang: 'ar', status: 'serving', addedAt: now - 2500000, calledAt: now - 420000, doneAt: null, followUpDate: '' },
    { id: 'p3', token: 3, name: 'Elena Morales', phone: '7700900333', countryCode: '44', lang: 'es', status: 'waiting', addedAt: now - 1500000, calledAt: null, doneAt: null, followUpDate: '' },
    { id: 'p4', token: 4, name: 'Aarav Kulkarni', phone: '9845000444', countryCode: '91', lang: 'kn', status: 'waiting', addedAt: now - 900000, calledAt: null, doneAt: null, followUpDate: '' }
  ];

  const queueObj = {
    doctorState: 'in',
    doctorBackAt: null,
    nextToken: 5,
    patients: demoPatients
  };

  const queues = { [`cedar-health::${qKey}`]: queueObj };
  const publicQueues = {
    'cedar-health_dr-patel': buildPublicBoard(clinics['cedar-health'], clinics['cedar-health'].doctors[0], 'Morning', today, queueObj)
  };
  return { clinics, queues, publicQueues };
}

function readDemo() {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  const seeded = seedDemoData();
  writeDemo(seeded);
  return seeded;
}

function writeDemo(state) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(state)); } catch (_) {}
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
    return !isFirebaseConfigured() || params.get('demo') === '1';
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
      const user = {
        uid: 'demo-user',
        email: email || 'demo@cedarhealth.example',
        clinicId: 'cedar-health',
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
    return null;
  },

  async subscribeMyClinic(clinicId, onData) {
    if (this.isDemo()) {
      const emit = () => onData(readDemo().clinics[clinicId] || null);
      emit();
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = emit;
      const onStorage = e => { if (e.key === DEMO_KEY) emit(); };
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
      const onStorage = e => { if (e.key === DEMO_KEY) emit(); };
      window.addEventListener('storage', onStorage);
      return () => { ch.close(); window.removeEventListener('storage', onStorage); };
    }

    const { db, fsMod } = await initFirebase();
    const ref = fsMod.doc(db, 'clinics', clinicId, 'queues', queueKey);
    return fsMod.onSnapshot(ref, snap => {
      onData(snap.exists() ? snap.data() : { ...empty, patients: [] });
    });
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
      const onStorage = e => { if (e.key === DEMO_KEY) emit(); };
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
