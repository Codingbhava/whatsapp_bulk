// Mirror of backend types — keep in sync with backend/src

export type DeviceStatus =
  | "disconnected"
  | "connecting"
  | "qr"
  | "connected"
  | "logged_out"
  | "error";

export interface Device {
  _id: string;
  name: string;
  phoneNumber: string;
  description?: string;
  status: DeviceStatus;
  qr?: string;
  waNumber?: string;
  waName?: string;
  lastConnectedAt?: string;
  lastDisconnectedAt?: string;
  lastError?: string;
  autoConnect: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CampaignMode =
  | "common_message"
  | "common_message_media"
  | "individual_message";

export type CampaignStatus =
  | "draft"
  | "running"
  | "paused"
  | "completed"
  | "cancelled";

export type MediaType = "image" | "video" | "document" | "audio";

export interface CampaignMedia {
  type: MediaType;
  source: "url" | "upload";
  url?: string;
  filename?: string;
  localPath?: string;
  mimetype?: string;
  caption?: string;
}

export interface Campaign {
  _id: string;
  name: string;
  description?: string;
  mode: CampaignMode;
  status: CampaignStatus;
  deviceIds: string[];
  commonMessage?: string;
  media?: CampaignMedia;
  sendIntervalMs: number;
  jitterMs: number;
  maxPerHour: number;
  startedAt?: string;
  completedAt?: string;
  totalTargets: number;
  greetingSentCount: number;
  repliedCount: number;
  actualSentCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
}

export type TargetStatus =
  | "pending"
  | "greeting_sending"
  | "greeting_sent"
  | "replied"
  | "actual_sending"
  | "sent"
  | "failed"
  | "skipped";

export interface CampaignTarget {
  _id: string;
  campaignId: string;
  deviceId?: string;
  phoneNumber: string;
  name?: string;
  message?: string;
  status: TargetStatus;
  greetingText?: string;
  greetingSentAt?: string;
  greetingMessageId?: string;
  replyText?: string;
  repliedAt?: string;
  actualSentAt?: string;
  actualMessageId?: string;
  retries: number;
  lastError?: string;
  extra?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  _id: string;
  key: string;
  sendIntervalMs: number;
  jitterMs: number;
  minDelayMs: number;
  maxDelayMs: number;
  maxPerHour: number;
  greetings: string[];
  noReplyTimeoutMinutes: number;
}

export type MessageDirection = "out" | "in";
export type MessageKind = "greeting" | "reply" | "actual" | "other";

export interface MessageLog {
  _id: string;
  deviceId?: string;
  campaignId?: string;
  targetId?: string;
  direction: MessageDirection;
  kind: MessageKind;
  phoneNumber?: string;
  text?: string;
  mediaUrl?: string;
  mediaType?: string;
  waMessageId?: string;
  error?: string;
  sentAt?: string;
  createdAt: string;
}

export interface CampaignStats {
  campaignId: string;
  status: CampaignStatus;
  total: number;
  counts: Record<TargetStatus, number>;
}

export interface AuthResponse {
  accessToken: string;
  user: { id: string; username: string };
}
