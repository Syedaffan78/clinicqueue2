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

const PRICES = { Basic: 2999, Pro: 5999, Ultra: 7999 }; // INR per month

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

