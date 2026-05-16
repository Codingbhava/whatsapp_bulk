/**
 * EventEmitter2 channel names used between WhatsappService, gateways, and the
 * campaign runner. Keep these in sync with subscribers.
 */
export const WaEvents = {
  /** payload: { deviceId, status, qr?, waNumber?, waName?, error? } */
  STATUS: 'wa.status',
  /** payload: { deviceId, qr } — qr is a data URL */
  QR: 'wa.qr',
  /** payload: { deviceId, from, fromNumber, text, messageId, raw } */
  INCOMING: 'wa.incoming',
  /** payload: { deviceId, to, messageId, text } */
  OUTGOING: 'wa.outgoing',
} as const;

export type WaStatusPayload = {
  deviceId: string;
  status: string;
  qr?: string | null;
  waNumber?: string;
  waName?: string;
  error?: string;
};

export type WaIncomingPayload = {
  deviceId: string;
  from: string;
  fromNumber: string;
  text: string;
  messageId: string;
  timestamp: number;
};

export type WaOutgoingPayload = {
  deviceId: string;
  to: string;
  toNumber: string;
  messageId?: string;
  text?: string;
  mediaType?: 'image' | 'video' | 'document' | 'audio';
};
