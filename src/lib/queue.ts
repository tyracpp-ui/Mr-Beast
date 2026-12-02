import { calculateBasicWaitMinutes } from './eta.ts';
import type { QueueTokenRecord, QueueTokenStatus, TokenQrPayload } from '../services/types.ts';

export const ACTIVE_TOKEN_STATUSES: readonly QueueTokenStatus[] = [
  'waiting',
  'called',
  'serving',
  'recalled',
];

export const SELF_CANCELLABLE_STATUSES: readonly QueueTokenStatus[] = ['waiting', 'recalled'];

export const TERMINAL_TOKEN_STATUSES: readonly QueueTokenStatus[] = [
  'completed',
  'cancelled',
  'no_show',
];

export const TOKEN_STATUS_META: Record<
  QueueTokenStatus,
  { label: string; textClass: string; bgClass: string }
> = {
  waiting: {
    label: 'Waiting',
    textClass: 'text-[var(--sq-text-strong)]',
    bgClass: 'bg-[var(--sq-surface-muted)] border-[var(--sq-border)]',
  },
  called: {
    label: 'Called',
    textClass: 'text-[var(--sq-warn-text)]',
    bgClass: 'bg-[var(--sq-warn-bg)] border-[var(--sq-warn-border)]',
  },
  recalled: {
    label: 'Recalled',
    textClass: 'text-[var(--sq-warn-text)]',
    bgClass: 'bg-[var(--sq-gold-soft)] border-[var(--sq-gold-border)]',
  },
  serving: {
    label: 'Serving',
    textClass: 'text-[var(--sq-success-text)]',
    bgClass: 'bg-[var(--sq-success-bg)] border-[var(--sq-success-border)]',
  },
  completed: {
    label: 'Completed',
    textClass: 'text-[var(--sq-success-text)]',
    bgClass: 'bg-[var(--sq-success-bg)] border-[var(--sq-success-border)]',
  },
  cancelled: {
    label: 'Cancelled',
    textClass: 'text-[var(--sq-text-muted)]',
    bgClass: 'bg-[var(--sq-surface-soft)] border-[var(--sq-border)]',
  },
  no_show: {
    label: 'No-Show',
    textClass: 'text-[var(--sq-danger-text)]',
    bgClass: 'bg-[var(--sq-danger-bg)] border-[var(--sq-danger-border)]',
  },
};

export function isActiveTokenStatus(status: QueueTokenStatus): boolean {
  return (ACTIVE_TOKEN_STATUSES as readonly string[]).includes(status);
}

export function canCustomerCancelToken(status: QueueTokenStatus): boolean {
  return (SELF_CANCELLABLE_STATUSES as readonly string[]).includes(status);
}

/**
 * Computes estimated wait time in minutes using centralized ETA bounds.
 * Returns 0 if the customer is currently called/recalled/serving.
 */
export function calculateEstimatedWaitMinutes(params: {
  status: QueueTokenStatus;
  waitingAhead: number;
  serviceDurationMinutes: number | null | undefined;
  activeCountersCount: number;
}): number | null {
  return calculateBasicWaitMinutes(params);
}

/**
 * Serializes ONLY safe token verification fields into the Token QR code.
 * Never includes private customer name, email, phone, or profile fields.
 */
export function buildSafeTokenQrString(token: QueueTokenRecord): string | null {
  if (!token.qr_secret) return null;
  const payload: TokenQrPayload = {
    tokenId: token.id,
    businessId: token.business_id,
    qrSecret: token.qr_secret,
  };
  return JSON.stringify(payload);
}

export interface ParsedTokenQrInput {
  tokenId?: string;
  businessId?: string;
  qrSecret?: string;
  rawInput: string;
}

export function parseTokenQrInput(raw: string): ParsedTokenQrInput {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { rawInput: '' };
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      return {
        tokenId: typeof parsed.tokenId === 'string' ? parsed.tokenId.trim() : undefined,
        businessId: typeof parsed.businessId === 'string' ? parsed.businessId.trim() : undefined,
        qrSecret: typeof parsed.qrSecret === 'string' ? parsed.qrSecret.trim() : undefined,
        rawInput: trimmed,
      };
    } catch {
      return { qrSecret: trimmed, rawInput: trimmed };
    }
  }

  return { qrSecret: trimmed, rawInput: trimmed };
}

export function isDeadlineExpired(deadlineIso: string | null, nowMs: number = Date.now()): boolean {
  if (!deadlineIso) return false;
  const deadlineMs = Date.parse(deadlineIso);
  if (!Number.isFinite(deadlineMs)) return false;
  return nowMs >= deadlineMs;
}

export function formatRemainingDeadline(
  deadlineIso: string | null,
  nowMs: number = Date.now()
): string | null {
  if (!deadlineIso) return null;
  const deadlineMs = Date.parse(deadlineIso);
  if (!Number.isFinite(deadlineMs)) return null;

  const diffSeconds = Math.floor((deadlineMs - nowMs) / 1000);
  if (diffSeconds <= 0) {
    return 'Expired';
  }
  const mins = Math.floor(diffSeconds / 60);
  const secs = diffSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')} remaining`;
}

export function slugifyBusinessName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const IST_OFFSET_MS = 330 * 60 * 1000;

export function getTodayIsoDate(nowMs: number = Date.now()): string {
  return new Date(nowMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function getIstStartOfTodayIso(nowMs: number = Date.now()): string {
  const istDate = getTodayIsoDate(nowMs);
  return `${istDate}T00:00:00+05:30`;
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return Notification.requestPermission();
}

export function sendTokenCallNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      tag: 'smartq-token-call',
    });
  } catch {
    // Some embedded contexts restrict Notification constructors; ignore cleanly.
  }
}
