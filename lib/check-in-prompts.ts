import { authStorage } from './auth-storage';

export const CHECK_IN_PROMPT_DELAY_MS = 2 * 60 * 60 * 1000;

export type CheckInPromptOpportunity = 'launch' | 'foreground';

export interface CheckInPromptRecord {
  day: string;
  dismissedAt: number | null;
  laterPromptShown: boolean;
}

export interface CheckInPromptDecision {
  shouldPrompt: boolean;
  record: CheckInPromptRecord | null;
}

const inMemoryRecords = new Map<string, CheckInPromptRecord>();

function localDay(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function isCheckInPromptRecord(value: unknown): value is CheckInPromptRecord {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const record = value as Partial<CheckInPromptRecord>;
  return (
    typeof record.day === 'string' &&
    (record.dismissedAt === null ||
      typeof record.dismissedAt === 'number') &&
    typeof record.laterPromptShown === 'boolean'
  );
}

export function evaluateCheckInPrompt(
  record: CheckInPromptRecord | null,
  opportunity: CheckInPromptOpportunity,
  now: number,
): CheckInPromptDecision {
  if (opportunity !== 'launch' && opportunity !== 'foreground') {
    return { shouldPrompt: false, record };
  }

  const today = localDay(now);
  if (!record || record.day !== today) {
    return {
      shouldPrompt: true,
      record: {
        day: today,
        dismissedAt: null,
        laterPromptShown: false,
      },
    };
  }

  if (
    opportunity === 'foreground' &&
    record.dismissedAt !== null &&
    !record.laterPromptShown &&
    now - record.dismissedAt >= CHECK_IN_PROMPT_DELAY_MS
  ) {
    return {
      shouldPrompt: true,
      record: { ...record, laterPromptShown: true },
    };
  }

  return { shouldPrompt: false, record };
}

function storageKey(userId: string): string {
  return `focus80:check-in-prompt:v1:${userId}`;
}

async function readRecord(userId: string): Promise<CheckInPromptRecord | null> {
  const key = storageKey(userId);
  const cached = inMemoryRecords.get(key);
  if (cached) {
    return cached;
  }

  try {
    const stored = await authStorage.getItem(key);
    if (!stored) {
      return null;
    }

    const record: unknown = JSON.parse(stored);
    if (isCheckInPromptRecord(record)) {
      inMemoryRecords.set(key, record);
      return record;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeRecord(
  userId: string,
  record: CheckInPromptRecord,
): Promise<void> {
  const key = storageKey(userId);
  inMemoryRecords.set(key, record);
  try {
    await authStorage.setItem(key, JSON.stringify(record));
  } catch {
    // Prompt persistence must never prevent access to the application.
  }
}

export async function shouldPromptForCheckIn(
  userId: string,
  opportunity: CheckInPromptOpportunity,
  now = Date.now(),
): Promise<boolean> {
  const decision = evaluateCheckInPrompt(
    await readRecord(userId),
    opportunity,
    now,
  );
  if (decision.shouldPrompt && decision.record) {
    await writeRecord(userId, decision.record);
  }
  return decision.shouldPrompt;
}

export async function dismissCheckInPrompt(
  userId: string,
  now = Date.now(),
): Promise<void> {
  const record = await readRecord(userId);
  if (record && record.day === localDay(now)) {
    await writeRecord(userId, { ...record, dismissedAt: now });
  }
}
