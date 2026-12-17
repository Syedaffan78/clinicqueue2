import http from 'node:http';
import * as baileys from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';

const makeWASocket =
  baileys.default?.default || baileys.default || baileys.makeWASocket;
const { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } = baileys;

const PORT = Number(process.env.PORT || process.env.WA_BRIDGE_PORT || 4001);
const SECRET = process.env.WHATSAPP_WEBHOOK_SECRET || '';

let sock = null;
let ready = false;
let latestQr = '';
let lastError = '';
let step = 'initializing';

async function startWhatsApp() {
  step = 'loading_auth';
  console.log('[WA] Loading auth state...');
  const { state, saveCreds } = await useMultiFileAuthState('.whatsapp-auth');

  step = 'fetching_version';
  console.log('[WA] Fetching latest WhatsApp Web version...');
  const { version } = await fetchLatestBaileysVersion().catch((e) => {
    console.warn('[WA] Version fetch fallback:', e?.message);
    return { version: [2, 3000, 1015901307] };
  });
  console.log('[WA] Using WA version:', version);

  step = 'connecting_socket';
  sock = makeWASocket({
    version,
    auth: state,
    browser: ['QueueFlow OPD', 'Chrome', '1.0.0'],
    printQRInTerminal: false,
    connectTimeoutMs: 30000,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      latestQr = qr;
      lastError = '';
      step = 'qr_ready';
      console.log('\n[WA] QR ready! Scan at http://localhost:' + PORT + '/qr or below:\n');
      qrcodeTerminal.generate(qr, { small: true });
    }
    if (connection === 'open') {
      ready = true;
      latestQr = '';
      lastError = '';
      step = 'connected';
      console.log('[WA] Connected and ready on port', PORT);
    } else if (connection === 'close') {
      ready = false;
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      lastError = lastDisconnect?.error?.message || `Disconnected (${statusCode ?? 'unknown'})`;
      step = 'closed';
      console.error('[WA] Connection closed:', lastError);
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) {
        setTimeout(() => startWhatsApp().catch((e) => {
          lastError = String(e);
          console.error('[WA] Reconnect error:', e);
        }), 2500);
      }
    }
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, ready, step, hasQr: Boolean(latestQr), lastError }));
    return;
  }

  if (req.method === 'GET' && req.url === '/qr') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (ready) {
      res.end('<html><body style="font-family:sans-serif;padding:40px;text-align:center"><h2>WhatsApp Connected</h2><p>Your WhatsApp bridge is active and ready.</p></body></html>');
      return;
    }
    if (!latestQr) {
      res.end(`<html><head><meta http-equiv="refresh" content="3"></head><body style="font-family:sans-serif;padding:40px;text-align:center"><h2>Waiting for QR code...</h2><p>Step: <code>${step}</code></p><p>${lastError ? `Error: ${lastError}` : 'Connecting to WhatsApp Web...'}</p><p>Refreshing automatically every 3s.</p></body></html>`);
      return;
    }
    const dataUrl = await QRCode.toDataURL(latestQr, { width: 320, margin: 2 });
    res.end(`<html><head><meta http-equiv="refresh" content="15"></head><body style="font-family:sans-serif;padding:40px;text-align:center"><h2>Scan with WhatsApp → Linked Devices</h2><img src="${dataUrl}" alt="WhatsApp QR" style="border:1px solid #ddd;border-radius:12px"/><p>Refreshes every 15s until connected.</p></body></html>`);
    return;
  }

  if (req.method !== 'POST' || req.url !== '/send') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  if (SECRET && req.headers.authorization !== `Bearer ${SECRET}`) {
    res.writeHead(401);
    res.end('Unauthorized');
    return;
  }

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));

  if (!sock || !ready) {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'WhatsApp bridge not connected yet' }));
    return;
  }

  const jid = `${String(body.to || '').replace(/\D/g, '')}@s.whatsapp.net`;

  try {
    if (body.message) {
      await sock.sendMessage(jid, { text: body.message });
    }

    if (body.invoicePdfBase64) {
      await sock.sendMessage(jid, {
        document: Buffer.from(body.invoicePdfBase64, 'base64'),
        mimetype: body.invoiceMimeType || 'application/pdf',
        fileName: body.invoiceFilename || 'invoice.pdf',
      });
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(err) }));
  }
});

server.listen(PORT, () => {
  console.log(`WhatsApp bridge listening on port ${PORT}`);
  startWhatsApp().catch((err) => {
    lastError = String(err);
    console.error('[WA] Fatal start error:', err);
  });
});
