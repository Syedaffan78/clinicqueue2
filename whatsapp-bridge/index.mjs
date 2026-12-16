import http from 'node:http';
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';

const PORT = Number(process.env.PORT || process.env.WA_BRIDGE_PORT || 4001);
const SECRET = process.env.WHATSAPP_WEBHOOK_SECRET || '';

let sock = null;
let ready = false;
let latestQr = '';

async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState('.whatsapp-auth');
  sock = makeWASocket({ auth: state, printQRInTerminal: false });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      latestQr = qr;
      console.log('\nScan this QR at /qr or below with WhatsApp -> Linked Devices:\n');
      qrcodeTerminal.generate(qr, { small: true });
    }
    if (connection === 'open') {
      ready = true;
      latestQr = '';
      console.log('WhatsApp bridge connected and ready on port', PORT);
    } else if (connection === 'close') {
      ready = false;
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startWhatsApp();
    }
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, ready, hasQr: Boolean(latestQr) }));
    return;
  }

  if (req.method === 'GET' && req.url === '/qr') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (ready) {
      res.end('<html><body style="font-family:sans-serif;padding:40px;text-align:center"><h2>WhatsApp Connected</h2><p>Your WhatsApp bridge is active and ready.</p></body></html>');
      return;
    }
    if (!latestQr) {
      res.end('<html><head><meta http-equiv="refresh" content="3"></head><body style="font-family:sans-serif;padding:40px;text-align:center"><h2>Waiting for QR code...</h2><p>Refreshing automatically.</p></body></html>');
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
  startWhatsApp().catch(console.error);
});
