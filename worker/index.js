/*
 * Cloudflare Worker â€” Free-tier backend for:
 *  1) POST /api/provision  -> Called by your future selling website / payment webhook
 *                             after a clinic pays. Creates the clinic in Firestore and
 *                             returns their live Reception, Admin, and Manual URLs.
 *  2) POST /api/whatsapp   -> Optional Pro-tier auto-send via Meta WhatsApp Cloud API.
 *
 * All secrets are stored in Cloudflare Worker Secrets (wrangler secret put ...).
 * NEVER commit secrets to code.
 */

import { parseInbound, decide, bookingReply, CAPS } from './booking.js';

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer'
};

function json(data, status = 200, origin = '*') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Webhook-Secret'
    }
  });
}

// shortcut: in-memory per-isolate rate cap; upgrade to Cloudflare Rate Limiting rule when traffic grows
const hits = new Map();
function isRateLimited(ip, limit = 60, windowMs = 60000) {
  const now = Date.now();
  const entry = hits.get(ip) || { count: 0, reset: now + windowMs };
  if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs; }
  entry.count += 1;
  hits.set(ip, entry);
  return entry.count > limit;
}

const PRICES = { Basic: 3999, Pro: 5999, Ultra: 14999 }; // INR per month

async function validSignature(raw, sigHex, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = new Uint8Array((sigHex.match(/../g) || []).map(h => parseInt(h, 16)));
  return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(raw));
}

const b64url = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Google access token from the service account JSON stored as a Worker secret
async function googleToken(env) {
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3000
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----|\s/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sigBuf = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claim}`));
  const sig = b64url(String.fromCharCode(...new Uint8Array(sigBuf)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${head}.${claim}.${sig}`
  });
  if (!res.ok) throw new Error('google token ' + res.status);
  return (await res.json()).access_token;
}

const sv = v => ({ stringValue: String(v) });

// Creates login + clinic. Safe to run twice for the same order (same clinic id, same login).
async function provisionClinic(env, orderId, n) {
  const token = await googleToken(env);
  const pid = env.FIREBASE_PROJECT_ID;
  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const email = n.ownerEmail.toLowerCase();

  // 1. Login account (ignore "already exists")
  const pw = crypto.randomUUID() + 'Aa1!';
  const mk = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${pid}/accounts`, {
    method: 'POST', headers: auth, body: JSON.stringify({ email, password: pw, emailVerified: true })
  });
  if (!mk.ok && !(await mk.text()).includes('EMAIL_EXISTS')) throw new Error('create user ' + mk.status);

  // 2. "Set your password" email
  await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${env.FIREBASE_WEB_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestType: 'PASSWORD_RESET', email, continueUrl: env.APP_BASE_URL + '/index.html' })
  });

  // 3. Clinic document
  const base = n.clinicName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 26) || 'clinic';
  const slug = `${base}-${orderId.slice(-4).toLowerCase()}`;
  const day = ms => new Date(Date.now() + ms).toISOString().slice(0, 10);
  const docName = n.doctorName;
  const fields = {
    id: sv(slug), name: sv(n.clinicName), logoUrl: sv(''), phone: sv(''),
    countryCode: sv(n.countryCode || '91'), timezone: sv('Asia/Kolkata'),
    opdHours: sv('10:00 AM - 2:00 PM · 6:00 PM - 9:00 PM'),
    plan: sv(n.plan), status: sv('active'), planStartedAt: sv(day(0)), renewsAt: sv(day(30 * 86400000)),
    ownerEmail: sv(email), staffEmails: { arrayValue: {} },
    doctors: { arrayValue: { values: [{ mapValue: { fields: {
      id: sv('dr-' + (docName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || '1')),
      name: sv(docName), specialty: sv('General Physician'),
      defaultMins: { integerValue: '10' },
      shifts: { arrayValue: { values: [sv('Morning'), sv('Evening')] } }
    } } }] } }
  };
  const put = await fetch(`https://firestore.googleapis.com/v1/projects/${pid}/databases/(default)/documents/clinics/${slug}`, {
    method: 'PATCH', headers: auth, body: JSON.stringify({ fields })
  });
  if (!put.ok) throw new Error('firestore ' + put.status);
  return slug;
}

// ---------- chat booking helpers (Firestore REST + Meta send) ----------

function istanbulDate(d) {
  // Clinic day boundaries are IST; the token counter is per day.
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  return ist.toISOString().slice(0, 10);
}

function fieldValue(v) {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fieldValue) } };
  if (v && typeof v === 'object') {
    const fields = {};
    for (const k of Object.keys(v)) fields[k] = fieldValue(v[k]);
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function fromFieldValue(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFieldValue);
  if ('mapValue' in v) {
    const out = {};
    const f = v.mapValue.fields || {};
    for (const k of Object.keys(f)) out[k] = fromFieldValue(f[k]);
    return out;
  }
  return null;
}

async function readClinic(env, token, clinicId) {
  if (!clinicId || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/.test(clinicId)) return null;
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/clinics/${clinicId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  const doc = await res.json();
  const data = {};
  const fields = doc.fields || {};
  for (const k of Object.keys(fields)) data[k] = fromFieldValue(fields[k]);
  return { ...data, id: clinicId };
}

async function countToday(env, token, clinic, today) {
  const base = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/clinics/${clinic.id}`;
  const res = await fetch(`${base}:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'queues' }] } })
  });
  if (!res.ok) return 0;
  const rows = await res.json();
  let count = 0;
  for (const row of rows) {
    const name = row.document && row.document.name || '';
    const key = name.split('/').pop();
    if (!key.includes('_' + today + '_')) continue;
    const pts = fromFieldValue((row.document.fields || {}).patients) || [];
    count += pts.length;
  }
  return count;
}

// Same rule as the browser: the counter is read and written inside one transaction.
async function allocateTokenRest(env, token, clinic, today, booking) {
  const doctors = Array.isArray(clinic.doctors) && clinic.doctors.length ? clinic.doctors : [{ id: 'dr-1', shifts: ['Morning'] }];
  const doctor = doctors[0];
  const hourIst = new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours();
  const shift = hourIst < 15 ? 'Morning' : 'Evening';
  const queueKey = `${doctor.id}_${today}_${shift}`;
  const path = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/clinics/${clinic.id}/queues/${queueKey}`;
  const base = `https://firestore.googleapis.com/v1/${path}`;
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const begin = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents:beginTransaction`, {
    method: 'POST', headers: auth, body: JSON.stringify({ options: { readWrite: {} } })
  });
  if (!begin.ok) throw new Error('beginTransaction ' + begin.status);
  const tx = (await begin.json()).transaction;

  const snap = await fetch(`${base}?transaction=${encodeURIComponent(tx)}`, { headers: auth });
  const exists = snap.ok;
  const doc = exists ? await snap.json() : null;
  const data = {};
  const fields = (doc && doc.fields) || {};
  for (const k of Object.keys(fields)) data[k] = fromFieldValue(fields[k]);
  const pts = Array.isArray(data.patients) ? data.patients : [];
  const tokenNum = Math.max(Number(data.nextToken) || 1, ...pts.map(p => (p.token || 0) + 1), 1);
  const record = { id: 'wa' + Date.now().toString(36), token: tokenNum, name: booking.name, phone: booking.phone, source: 'chat', status: 'waiting', addedAt: Date.now() };
  const nextDoc = { doctorState: data.doctorState || 'in', doctorBackAt: data.doctorBackAt || null, nextToken: tokenNum + 1, patients: pts.concat(record) };

  const commitBody = {
    transaction: tx,
    writes: [{
      update: { name: path, fields: Object.fromEntries(Object.keys(nextDoc).map(k => [k, fieldValue(nextDoc[k])])) },
      ...(exists && doc.updateTime ? { currentDocument: { updateTime: doc.updateTime } } : {})
    }]
  };
  const commit = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents:commit`, {
    method: 'POST', headers: auth, body: JSON.stringify(commitBody)
  });
  if (!commit.ok) throw new Error('commit ' + commit.status);
  return { token: tokenNum, ahead: pts.filter(p => p.status === 'waiting').length, doctorId: doctor.id };
}

async function readWaState(env, token, waId) {
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/waState/${waId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  const doc = await res.json();
  const fields = doc.fields || {};
  const step = fields.step && fields.step.stringValue;
  const clinic = fields.clinic && fields.clinic.stringValue;
  return step ? { step, clinic } : null;
}

async function writeWaState(env, token, waId, state) {
  const base = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/waState/${waId}`;
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  if (!state) {
    await fetch(base, { method: 'DELETE', headers: auth }).catch(() => {});
    return;
  }
  await fetch(base, {
    method: 'PATCH', headers: auth,
    body: JSON.stringify({ fields: { step: { stringValue: state.step }, clinic: { stringValue: state.clinic }, updatedAt: { integerValue: String(Date.now()) } } })
  }).catch(() => {});
}

async function sendWhatsApp(env, reply) {
  const to = String(reply.to || '').replace(/\D/g, '');
  if (!to) return;
  const payload = reply.type === 'interactive'
    ? { messaging_product: 'whatsapp', to, type: 'interactive', interactive: { type: 'button', body: { text: reply.body }, action: { buttons: reply.buttons.map(b => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) } } }
    : { messaging_product: 'whatsapp', to, type: 'text', text: { body: reply.text } };
  await fetch(`https://graph.facebook.com/v20.0/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
    body: JSON.stringify(payload)
  });
}

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN || '*';
    if (request.method === 'OPTIONS') return json({ ok: true }, 204, allowedOrigin);

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (isRateLimited(ip)) return json({ error: 'Too many requests' }, 429, allowedOrigin);

    const url = new URL(request.url);

    // 1a. Pricing page asks for a Razorpay order (price is fixed here, never trusted from the browser)
    if (url.pathname === '/api/checkout' && request.method === 'POST') {
      if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ error: 'Payments not configured' }, 501, allowedOrigin);
      const b = await request.json().catch(() => null);
      const email = String(b && b.ownerEmail || '').trim().toLowerCase();
      const name = String(b && b.clinicName || '').trim().slice(0, 80);
      const doctor = String(b && b.doctorName || '').trim().slice(0, 60);
      if (!PRICES[b && b.plan] || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || !doctor) {
        return json({ error: 'Please fill all fields' }, 400, allowedOrigin);
      }
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`) },
        body: JSON.stringify({
          amount: PRICES[b.plan] * 100, currency: 'INR', receipt: 'qf_' + Date.now(),
          notes: { clinicName: name, ownerEmail: email, plan: b.plan, doctorName: doctor, countryCode: String(b.countryCode || '91').replace(/\D/g, '').slice(0, 4) }
        })
      });
      if (!res.ok) return json({ error: 'Could not start payment' }, 502, allowedOrigin);
      const o = await res.json();
      return json({ orderId: o.id, amount: o.amount, keyId: env.RAZORPAY_KEY_ID }, 200, allowedOrigin);
    }

    // 1b. Razorpay tells us a payment succeeded -> verify signature -> create the clinic
    if (url.pathname === '/api/webhook/razorpay' && request.method === 'POST') {
      const raw = await request.text();
      const sig = request.headers.get('X-Razorpay-Signature') || '';
      if (!env.RAZORPAY_WEBHOOK_SECRET || !(await validSignature(raw, sig, env.RAZORPAY_WEBHOOK_SECRET))) {
        return json({ error: 'Bad signature' }, 401, allowedOrigin);
      }
      const evt = JSON.parse(raw);
      if (evt.event !== 'order.paid') return json({ ok: true, ignored: true }, 200, allowedOrigin);
      const order = evt.payload && evt.payload.order && evt.payload.order.entity;
      if (!order || !order.notes || !order.notes.ownerEmail) return json({ error: 'No order notes' }, 400, allowedOrigin);
      try {
        const out = await provisionClinic(env, order.id, order.notes);
        return json({ ok: true, clinicId: out }, 200, allowedOrigin);
      } catch (e) {
        console.error('provision failed', e && e.message);
        return json({ error: 'Provision failed' }, 500, allowedOrigin); // Razorpay retries automatically
      }
    }
    // Meta's one-time webhook check: echo the challenge when the verify token matches.
    if (url.pathname === '/wa/webhook' && request.method === 'GET') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && env.WHATSAPP_VERIFY_TOKEN && token === env.WHATSAPP_VERIFY_TOKEN) {
        return new Response(String(challenge || ''), { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      return new Response('forbidden', { status: 403 });
    }

    // 1c. WhatsApp inbound webhook: patients book a token from the chat (Ultra plan).
    //     Meta posts here. Without the service account secret the endpoint answers in
    //     simulate mode, so the whole conversation can be exercised before Meta exists.
    if (url.pathname === '/wa/webhook' && request.method === 'POST') {
      const raw = await request.text();
      let body = null;
      try { body = JSON.parse(raw); } catch (_) { return json({ error: 'Bad JSON' }, 400, allowedOrigin); }

      const inbound = parseInbound(body);
      if (!inbound) return json({ ok: true, ignored: 'no message' }, 200, allowedOrigin);

      const sim = body.simulate || null;
      const canWrite = Boolean(env.FIREBASE_SERVICE_ACCOUNT) && !sim;
      const today = istanbulDate(new Date());

      let clinic = null;
      let todayCount = 0;
      if (sim) {
        clinic = sim.clinic || null;
        todayCount = Number(sim.todayCount || 0);
      } else if (inbound.clinic) {
        const token = await googleToken(env).catch(() => null);
        if (token) {
          clinic = await readClinic(env, token, inbound.clinic);
          if (clinic) todayCount = await countToday(env, token, clinic, today);
        }
      }

      // The name step needs to remember which clinic the patient is booking. In live mode that
      // lives in waState/{waId}; in simulate mode the caller passes it in.
      let savedState = (sim && sim.state) || null;
      if (!sim && env.FIREBASE_SERVICE_ACCOUNT) {
        const st = await googleToken(env).catch(() => null);
        if (st) savedState = await readWaState(env, st, inbound.waId);
      }

      const facts = {
        clinic,
        now: Date.now(),
        todayCount,
        avgMins: Number((sim && sim.avgMins) || (clinic && clinic.avgMins) || 10),
        state: savedState
      };
      const out = decide(inbound, facts);

      if (out.action === 'book' && canWrite && clinic) {
        const doc = await readClinic(env, await googleToken(env), clinic.id);
        const alloc = await allocateTokenRest(env, await googleToken(env), doc, today, out.booking);
        const track = (env.APP_BASE_URL || '') + '/patient.html?c=' + encodeURIComponent(doc.id) + '&d=' + encodeURIComponent(alloc.doctorId) + '&t=' + alloc.token + '&dt=' + today;
        const msg = bookingReply(doc, alloc.token, alloc.ahead, facts.avgMins, track);
        msg.to = inbound.waId;
        out.replies = [msg];
      } else if (out.action === 'book') {
        // No service account yet: show the exact reply the patient would get, with a sample token.
        const sample = todayCount + 1;
        const track = (env.APP_BASE_URL || '') + '/patient.html?c=' + encodeURIComponent(clinic ? clinic.id : inbound.clinic) + '&d=sample&t=' + sample + '&dt=' + today;
        const msg = bookingReply(clinic || { name: inbound.clinic, upiId: '' }, sample, todayCount, facts.avgMins, track);
        msg.to = inbound.waId;
        out.replies = [msg];
        out.simulated = true;
      }

      if (!sim && env.FIREBASE_SERVICE_ACCOUNT) {
        const st = await googleToken(env).catch(() => null);
        if (st) await writeWaState(env, st, inbound.waId, out.state);
      }

      // Real Meta send only when both the Cloud API token and the number are configured.
      if (env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID && !sim) {
        for (const r of out.replies) await sendWhatsApp(env, r);
      }
      return json({ ok: true, action: out.action, simulated: !canWrite, replies: out.replies, state: out.state || null }, 200, allowedOrigin);
    }

    // 2. Optional Pro-tier WhatsApp Cloud API sender
    if (url.pathname === '/api/whatsapp' && request.method === 'POST') {
      if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) {
        return json({ error: 'WhatsApp Cloud API not configured' }, 501, allowedOrigin);
      }
      const body = await request.json().catch(() => null);
      if (!body || !body.to || !body.text) {
        return json({ error: 'to and text are required' }, 400, allowedOrigin);
      }
      const res = await fetch(`https://graph.facebook.com/v20.0/${env.WHATSAPP_PHONE_ID}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.WHATSAPP_TOKEN}`
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: String(body.to).replace(/\D/g, ''),
          type: 'text',
          text: { body: String(body.text) }
        })
      });
      return json({ ok: res.ok }, res.ok ? 200 : 502, allowedOrigin);
    }

    return json({ error: 'Not found' }, 404, allowedOrigin);
  }
};

