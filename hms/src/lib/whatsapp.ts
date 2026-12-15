export const WHATSAPP_CAPS = { BASIC: 50, PRO: 150, ULTRA: 300 } as const;

export interface InboundMessage {
  waId: string;
  profileName: string;
  text: string;
  buttonId: string;
  clinicSlug: string;
}

export function parseInboundWhatsApp(body: unknown): InboundMessage | null {
  const b = body as Record<string, unknown> | null;
  const entry = Array.isArray(b?.entry) ? (b.entry[0] as Record<string, unknown>) : null;
  const change = Array.isArray(entry?.changes) ? (entry.changes[0] as Record<string, unknown>) : null;
  const value = (change?.value as Record<string, unknown>) ?? null;
  const msg = Array.isArray(value?.messages) ? (value.messages[0] as Record<string, unknown>) : null;
  if (!msg) return null;

  const contacts = Array.isArray(value?.contacts) ? (value.contacts[0] as Record<string, unknown>) : {};
  const waId = String(msg.from ?? '').replace(/\D/g, '');
  const textObj = msg.text as Record<string, unknown> | undefined;
  const text = String(textObj?.body ?? '').slice(0, 200);
  const interactive = msg.interactive as Record<string, unknown> | undefined;
  const btnReply = interactive?.button_reply as Record<string, unknown> | undefined;
  const buttonId = String(btnReply?.id ?? '');

  let clinicSlug = '';
  const fromText = text.match(/^\s*BOOK-([a-zA-Z0-9-]{1,64})\s*$/);
  if (fromText) clinicSlug = fromText[1];
  const fromButton = buttonId.match(/^(?:BOOK|NAME)\|([a-zA-Z0-9-]{1,64})/);
  if (!clinicSlug && fromButton) clinicSlug = fromButton[1];

  const profile = contacts?.profile as Record<string, unknown> | undefined;

  return {
    waId,
    profileName: String(profile?.name ?? '').slice(0, 60),
    text,
    buttonId,
    clinicSlug,
  };
}

export function fmtWait(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m <= 1) return 'any moment now';
  return `about ${m} min`;
}
