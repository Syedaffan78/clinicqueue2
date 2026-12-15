/*
 * WhatsApp chat booking - pure logic.
 *
 * Nothing in this file touches the network, so every branch can be exercised directly in a
 * test harness. The worker (worker/index.js) does the Firestore reads, the token transaction
 * and the Meta send, and calls decide() for the words.
 *
 * Flow, fewest taps possible:
 *   1. The clinic prints or shares a link: wa.me/<business number>?text=BOOK-<clinicSlug>
 *   2. The patient sends it. We reply with one button, "Book a token".
 *   3. They tap it. We ask for the patient's name (their WhatsApp number is used as the phone,
 *      so it never gets typed twice).
 *   4. They send a name. We take the next token in a transaction and reply with the token,
 *      the wait, the clinic's UPI line if it has one, and the tracking link.
 *
 * Refusals are spoken, never silent: paused clinic, plan without chat booking, daily cap,
 * unknown link.
 */

export const CAPS = { Basic: 50, Pro: 150, Ultra: 300 };
export const CHAT_BOOKING_PLANS = ['Ultra'];

const SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/;

// Meta sends one entry per message. We only care about text and button replies.
export function parseInbound(body) {
  const entry = (body && body.entry && body.entry[0]) || null;
  const change = (entry && entry.changes && entry.changes[0]) || null;
  const value = (change && change.value) || null;
  const msg = (value && value.messages && value.messages[0]) || null;
  if (!msg) return null;

  const contact = (value.contacts && value.contacts[0]) || {};
  const waId = String(msg.from || '').replace(/\D/g, '');
  const text = (msg.text && msg.text.body) || '';
  const buttonId = (msg.interactive && msg.interactive.button_reply && msg.interactive.button_reply.id) || '';

  let clinic = '';
  const fromText = text.match(/^\s*BOOK-([a-zA-Z0-9-]{1,64})\s*$/);
  if (fromText) clinic = fromText[1];
  const fromButton = buttonId.match(/^(?:BOOK|NAME)\|([a-zA-Z0-9-]{1,64})/);
  if (!clinic && fromButton) clinic = fromButton[1];

  return {
    waId,
    profileName: String(contact.profile && contact.profile.name || '').slice(0, 60),
    text: String(text).slice(0, 200),
    buttonId,
    clinic,
    isNameStep: /^NAME\|/.test(buttonId)
  };
}

export function fmtWait(mins) {
  const m = Math.max(0, Math.round(mins));
  if (m <= 1) return 'any moment now';
  return 'about ' + m + ' min';
}

function capFor(plan) {
  return CAPS[plan] || CAPS.Basic;
}

/*
 * Everything the bot decides, from facts the caller already looked up.
 *
 * facts = {
 *   clinic: { id, name, plan, status, renewsAt, graceEndsAtMs, upiId, phone, slug },
 *   now: epoch ms,
 *   todayCount: patients already given a token today at this clinic,
 *   avgMins: average minutes per patient,
 *   trackBase: URL base for patient links,
 *   state: { step, clinic } | null   // waState document for this number, if any
 * }
 * inbound = output of parseInbound
 *
 * Returns { action, replies, state }
 *   action: 'none' | 'ask' | 'book' | 'refuse'
 *   state:  what to persist for this number (null clears it)
 */
export function decide(inbound, facts) {
  const now = facts.now || Date.now();
  const clinic = facts.clinic || null;
  const reply = (text, buttons) => {
    const out = { to: inbound.waId, type: buttons ? 'interactive' : 'text' };
    if (buttons) {
      out.body = text;
      out.buttons = buttons;
    } else {
      out.text = text;
    }
    return out;
  };

  if (!inbound || !inbound.waId) {
    return { action: 'none', replies: [], state: null };
  }

  // No clinic in this message: either a name reply in progress, or an unhelpful message.
  if (!inbound.clinic) {
    const waiting = facts.state && facts.state.step === 'askName' && facts.state.clinic;
    if (waiting && inbound.text && inbound.text.trim().length >= 2) {
      return book({ inbound, facts, clinic, name: inbound.text.trim().slice(0, 60), reply });
    }
    return {
      action: 'none',
      replies: [reply('Send the booking link your clinic gave you, or ask at the reception desk.')],
      state: null
    };
  }

  if (!clinic) {
    return {
      action: 'refuse',
      replies: [reply('This booking link is not active. Please ask the clinic for a new one.')],
      state: null
    };
  }

  // Paused by hand, or the renewal plus its grace days has run out.
  const graceEnd = Number(clinic.graceEndsAtMs || 0);
  const paused = clinic.status === 'suspended' || (graceEnd > 0 && now > graceEnd);
  if (paused) {
    return {
      action: 'refuse',
      replies: [reply(clinic.name + ' is not taking bookings right now. Please call the clinic' + (clinic.phone ? ' on ' + clinic.phone : '') + '.')],
      state: null
    };
  }

  if (!CHAT_BOOKING_PLANS.includes(clinic.plan)) {
    return {
      action: 'refuse',
      replies: [reply('Booking from WhatsApp is not switched on for ' + clinic.name + '. Please come to the reception desk or call' + (clinic.phone ? ' ' + clinic.phone : ' the clinic') + '.')],
      state: null
    };
  }

  const cap = capFor(clinic.plan);
  const todayCount = Number(facts.todayCount || 0);
  if (todayCount >= cap) {
    return {
      action: 'refuse',
      replies: [reply(clinic.name + ' has given out all ' + cap + ' tokens for today. Please come tomorrow morning or call' + (clinic.phone ? ' ' + clinic.phone : ' the clinic') + '.')],
      state: null
    };
  }

  // They tapped the Book a token button: ask for the name, once.
  if (/^BOOK\|/.test(inbound.buttonId)) {
    return {
      action: 'ask',
      replies: [reply('Reply with the patient name. We will use this WhatsApp number, ' + inbound.waId + ', for the token.')],
      state: { step: 'askName', clinic: clinic.id }
    };
  }

  // Any other message that already names the clinic: offer the single button.
  return {
    action: 'ask',
    replies: [reply(clinic.name + ': book a token for today?', [{ id: 'BOOK|' + clinic.id, title: 'Book a token' }])],
    state: null
  };
}

function book({ inbound, facts, clinic, name, reply }) {
  const cap = capFor(clinic.plan);
  const todayCount = Number(facts.todayCount || 0);
  if (todayCount >= cap) {
    return {
      action: 'refuse',
      replies: [reply(clinic.name + ' has given out all ' + cap + ' tokens for today. Please come tomorrow morning.')],
      state: null
    };
  }
  const wait = fmtWait((Number(facts.avgMins) || 10) * (todayCount + 1));
  return {
    action: 'book',
    booking: { clinicId: clinic.id, name, phone: inbound.waId, source: 'chat' },
    replies: [], // filled by the caller once the token exists, see bookingReply()
    state: null,
    waitHint: wait
  };
}

// The reply that carries the token. Called after the transaction returns the number.
export function bookingReply(clinic, token, ahead, avgMins, trackUrl) {
  const lines = [
    'Token ' + token + ' for ' + clinic.name + '.',
    ahead > 0 ? ahead + ' patient' + (ahead === 1 ? '' : 's') + ' ahead of you, ' + fmtWait(avgMins * ahead) + '.' : 'You are next.',
    'Track it live: ' + trackUrl
  ];
  if (clinic.upiId) {
    lines.push('Pay now if you like: UPI ' + clinic.upiId + ', or pay at the desk.');
  } else {
    lines.push('Pay at the desk.');
  }
  lines.push('Reply CANCEL to give up this token.');
  return { to: null, type: 'text', text: lines.join('\n') };
}
