/*
 * Cloudflare Worker — Free-tier backend for:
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

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN || '*';
    if (request.method === 'OPTIONS') return json({ ok: true }, 204, allowedOrigin);

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (isRateLimited(ip)) return json({ error: 'Too many requests' }, 429, allowedOrigin);

    const url = new URL(request.url);

    // 1. Auto-provision a paid hospital account from your selling website / payment webhook
    if (url.pathname === '/api/provision' && request.method === 'POST') {
      const secret = request.headers.get('X-Webhook-Secret');
      if (!env.PROVISION_SECRET || secret !== env.PROVISION_SECRET) {
        return json({ error: 'Unauthorized' }, 401, allowedOrigin);
      }

      const body = await request.json().catch(() => null);
      if (!body || !body.clinicName || !body.ownerEmail) {
        return json({ error: 'clinicName and ownerEmail are required' }, 400, allowedOrigin);
      }

      const slug = (body.slug || body.clinicName)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || ('clinic-' + Date.now().toString(36));

      const appBase = (env.APP_BASE_URL || 'https://your-domain.pages.dev').replace(/\/$/, '');

      // When FIREBASE_PROJECT_ID and FIREBASE_REST_TOKEN are configured in Worker secrets,
      // write the clinic document directly to Firestore.
      if (env.FIREBASE_PROJECT_ID && env.FIREBASE_REST_TOKEN) {
        const docUrl = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/clinics/${slug}`;
        const today = new Date().toISOString().slice(0, 10);
        const renewsAt = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
        const fsBody = {
          fields: {
            id: { stringValue: slug },
            name: { stringValue: String(body.clinicName) },
            ownerEmail: { stringValue: String(body.ownerEmail) },
            countryCode: { stringValue: String(body.countryCode || '91') },
            timezone: { stringValue: String(body.timezone || 'Asia/Kolkata') },
            plan: { stringValue: String(body.plan || 'Basic') },
            status: { stringValue: 'active' },
            planStartedAt: { stringValue: today },
            renewsAt: { stringValue: renewsAt },
            opdHours: { stringValue: '10:00 AM - 2:00 PM · 6:00 PM - 9:00 PM' }
          }
        };
        const res = await fetch(docUrl, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.FIREBASE_REST_TOKEN}`
          },
          body: JSON.stringify(fsBody)
        });
        if (!res.ok) {
          return json({ error: 'Failed to create clinic in Firestore' }, 502, allowedOrigin);
        }
      }

      return json({
        ok: true,
        clinicId: slug,
        links: {
          reception: `${appBase}/index.html`,
          admin: `${appBase}/admin.html`,
          manual: `${appBase}/manual.html`
        }
      }, 200, allowedOrigin);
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
