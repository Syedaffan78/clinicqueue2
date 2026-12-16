/**
 * Local Personal WhatsApp Bridge (Baileys) for QueueFlow OPD
 *
 * One-time setup:
 *   npm install --no-save @whiskeysockets/baileys qrcode-terminal
 *   node scripts/whatsapp-bridge.mjs
 *
 * Scan the terminal QR code with your personal WhatsApp (Linked Devices),
 * and set WHATSAPP_WEBHOOK_URL="http://localhost:4001/send" in .env.
 */

import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');

const PORT = Number(process.env.WA_BRIDGE_PORT || 4001);
const SECRET = process.env.WHATSAPP_WEBHOOK_SECRET || '';

let sock = null;
let ready = false;

async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState('.whatsapp-auth');
  sock = makeWASocket({ auth: state, printQRInTerminal: false });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log('\nScan this QR with your personal WhatsApp -> Linked Devices:\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      ready = true;
      console.log('Personal WhatsApp bridge connected and ready on port', PORT);
    } else if (connection === 'close') {
      ready = false;
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startWhatsApp();
    }
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, ready }));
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
  console.log(`WhatsApp webhook listening on http://localhost:${PORT}/send`);
  startWhatsApp().catch(console.error);
});
