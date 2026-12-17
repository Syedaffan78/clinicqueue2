import { EventEmitter } from 'node:events';

export type ClinicEventType =
  | 'queue_updated'
  | 'opd_status_changed'
  | 'billing_updated'
  | 'payment_confirmed';

export interface ClinicEventPayload {
  type: ClinicEventType;
  clinicId: string;
  ts: number;
}

const globalForEvents = globalThis as unknown as {
  clinicEventBus: EventEmitter | undefined;
};

const bus = globalForEvents.clinicEventBus ?? new EventEmitter();
bus.setMaxListeners(200);

if (process.env.NODE_ENV !== 'production') {
  globalForEvents.clinicEventBus = bus;
}

export function emitClinicEvent(clinicId: string, type: ClinicEventType) {
  const payload: ClinicEventPayload = { type, clinicId, ts: Date.now() };
  bus.emit(`clinic:${clinicId}`, payload);
}

export function subscribeClinicEvents(
  clinicId: string,
  handler: (payload: ClinicEventPayload) => void
): () => void {
  const channel = `clinic:${clinicId}`;
  bus.on(channel, handler);
  return () => {
    bus.off(channel, handler);
  };
}
