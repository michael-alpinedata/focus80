import type { SupabaseClient } from '@supabase/supabase-js';
import { authStorage } from './auth-storage';

export type ProgressiveTipId =
  | 'check_in'
  | 'roadmap_next_action'
  | 'validation_80'
  | 'quick_idea';

export interface OnboardingState {
  initial_completed: boolean;
  initial_deferred: boolean;
  dismissed_tips: ProgressiveTipId[];
}

export type OnboardingClient = Pick<Partial<SupabaseClient>, 'from'>;

const KNOWN_TIPS: ProgressiveTipId[] = [
  'check_in',
  'roadmap_next_action',
  'validation_80',
  'quick_idea',
];

const memoryOnboardingStore = new Map<string, OnboardingState>();

function defaultOnboardingState(): OnboardingState {
  return {
    initial_completed: false,
    initial_deferred: false,
    dismissed_tips: [],
  };
}

function storageKey(userId: string): string {
  return `focus80:onboarding:v1:${userId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingRelationError(error: unknown): boolean {
  if (!error) return false;
  const text =
    error instanceof Error
      ? error.message
      : isRecord(error) && typeof error.message === 'string'
        ? error.message
        : '';
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /does not exist|schema cache|could not find the table/i.test(text)
  );
}

function normalizeState(value: unknown): OnboardingState {
  if (!isRecord(value)) return defaultOnboardingState();
  const rawTips = Array.isArray(value.dismissed_tips) ? value.dismissed_tips : [];
  const dismissed_tips = rawTips.filter(
    (tip): tip is ProgressiveTipId =>
      typeof tip === 'string' &&
      KNOWN_TIPS.includes(tip as ProgressiveTipId),
  );
  return {
    initial_completed: value.initial_completed === true,
    initial_deferred: value.initial_deferred === true,
    dismissed_tips: Array.from(new Set(dismissed_tips)),
  };
}

export function clearOnboardingMemoryStore(): void {
  memoryOnboardingStore.clear();
}

export function shouldShowInitialOnboarding(
  state: OnboardingState,
  projectCount: number,
): boolean {
  return (
    projectCount === 0 && !state.initial_completed && !state.initial_deferred
  );
}

export function isTipVisible(
  state: OnboardingState,
  tipId: ProgressiveTipId,
): boolean {
  return !state.dismissed_tips.includes(tipId);
}

async function readLocalState(userId: string): Promise<OnboardingState> {
  const cached = memoryOnboardingStore.get(userId);
  if (cached) return cached;

  try {
    const raw = await authStorage.getItem(storageKey(userId));
    if (!raw) return defaultOnboardingState();
    const parsed = normalizeState(JSON.parse(raw));
    memoryOnboardingStore.set(userId, parsed);
    return parsed;
  } catch {
    return defaultOnboardingState();
  }
}

async function writeLocalState(
  userId: string,
  state: OnboardingState,
): Promise<void> {
  memoryOnboardingStore.set(userId, state);
  try {
    await authStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    // Persistence failure must never block onboarding navigation.
  }
}

export async function loadOnboardingState(
  client: OnboardingClient,
  userId: string,
): Promise<OnboardingState> {
  if (!userId) return defaultOnboardingState();

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('user_onboarding_state')
        .select('initial_completed, initial_deferred, dismissed_tips')
        .eq('user_id', userId)
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeState(data);
        await writeLocalState(userId, normalized);
        return normalized;
      }
      if (!error && data === null) {
        return await readLocalState(userId);
      }
      if (error && !isMissingRelationError(error)) {
        return await readLocalState(userId);
      }
    } catch {
      return await readLocalState(userId);
    }
  }

  return readLocalState(userId);
}

async function saveOnboardingState(
  client: OnboardingClient,
  userId: string,
  nextState: OnboardingState,
): Promise<OnboardingState> {
  await writeLocalState(userId, nextState);

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('user_onboarding_state')
        .upsert(
          {
            user_id: userId,
            initial_completed: nextState.initial_completed,
            initial_deferred: nextState.initial_deferred,
            dismissed_tips: nextState.dismissed_tips,
          },
          { onConflict: 'user_id' },
        )
        .select('initial_completed, initial_deferred, dismissed_tips')
        .single();

      if (!error && data) {
        const normalized = normalizeState(data);
        await writeLocalState(userId, normalized);
        return normalized;
      }
    } catch {
      // Local fallback remains active until DB migration is applied.
    }
  }

  return nextState;
}

export async function markInitialOnboardingCompleted(
  client: OnboardingClient,
  userId: string,
): Promise<OnboardingState> {
  const current = await loadOnboardingState(client, userId);
  return saveOnboardingState(client, userId, {
    ...current,
    initial_completed: true,
  });
}

export async function deferInitialOnboarding(
  client: OnboardingClient,
  userId: string,
): Promise<OnboardingState> {
  const current = await loadOnboardingState(client, userId);
  return saveOnboardingState(client, userId, {
    ...current,
    initial_deferred: true,
  });
}

export async function dismissProgressiveTip(
  client: OnboardingClient,
  userId: string,
  tipId: ProgressiveTipId,
): Promise<OnboardingState> {
  const current = await loadOnboardingState(client, userId);
  if (current.dismissed_tips.includes(tipId)) return current;
  return saveOnboardingState(client, userId, {
    ...current,
    dismissed_tips: [...current.dismissed_tips, tipId],
  });
}
