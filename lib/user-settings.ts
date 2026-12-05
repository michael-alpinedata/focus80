import type { SupabaseClient } from '@supabase/supabase-js';
import { authStorage } from './auth-storage';

export type InteractionPreference = 'Texte' | 'Voix';

export interface UserSettings {
  user_id: string;
  contextual_notifications_enabled: boolean;
  interaction_preference: InteractionPreference;
  updated_at: string;
}

export type PreferenceProposalStatus = 'pending' | 'accepted' | 'dismissed';

export interface PreferenceProposal {
  id: string;
  user_id: string;
  setting_key: 'contextual_notifications_enabled' | 'interaction_preference';
  proposed_value: string;
  explanation: string;
  status: PreferenceProposalStatus;
  created_at: string;
}

export type UserSettingsClient = Pick<Partial<SupabaseClient>, 'from'>;

const settingsMemoryStore = new Map<string, UserSettings>();
const proposalsMemoryStore = new Map<string, PreferenceProposal[]>();
let localProposalCounter = 0;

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

function defaultSettings(userId: string): UserSettings {
  return {
    user_id: userId,
    contextual_notifications_enabled: true,
    interaction_preference: 'Texte',
    updated_at: new Date().toISOString(),
  };
}

function storageKey(userId: string): string {
  return `focus80:user-settings:v1:${userId}`;
}

function normalizeSettings(userId: string, raw: unknown): UserSettings {
  if (!isRecord(raw)) return defaultSettings(userId);
  return {
    user_id: userId,
    contextual_notifications_enabled:
      typeof raw.contextual_notifications_enabled === 'boolean'
        ? raw.contextual_notifications_enabled
        : true,
    interaction_preference:
      raw.interaction_preference === 'Voix' ? 'Voix' : 'Texte',
    updated_at:
      typeof raw.updated_at === 'string'
        ? raw.updated_at
        : new Date().toISOString(),
  };
}

export function clearUserSettingsStores(): void {
  settingsMemoryStore.clear();
  proposalsMemoryStore.clear();
  localProposalCounter = 0;
}

async function readLocalSettings(userId: string): Promise<UserSettings> {
  const cached = settingsMemoryStore.get(userId);
  if (cached) return cached;
  try {
    const raw = await authStorage.getItem(storageKey(userId));
    if (!raw) return defaultSettings(userId);
    const parsed = normalizeSettings(userId, JSON.parse(raw));
    settingsMemoryStore.set(userId, parsed);
    return parsed;
  } catch {
    return defaultSettings(userId);
  }
}

async function writeLocalSettings(settings: UserSettings): Promise<void> {
  settingsMemoryStore.set(settings.user_id, settings);
  try {
    await authStorage.setItem(
      storageKey(settings.user_id),
      JSON.stringify(settings),
    );
  } catch {
    // Keep in-memory state if local storage fails.
  }
}

export async function loadUserSettings(
  client: UserSettingsClient,
  userId: string,
): Promise<UserSettings> {
  if (!userId) return defaultSettings('');

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('user_settings')
        .select(
          'user_id, contextual_notifications_enabled, interaction_preference, updated_at',
        )
        .eq('user_id', userId)
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeSettings(userId, data);
        await writeLocalSettings(normalized);
        return normalized;
      }
      if (!error && data === null) {
        return readLocalSettings(userId);
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de charger vos réglages.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de charger vos réglages.');
      }
    }
  }

  return readLocalSettings(userId);
}

export async function saveUserSettings(
  client: UserSettingsClient,
  userId: string,
  patch: Partial<
    Pick<
      UserSettings,
      'contextual_notifications_enabled' | 'interaction_preference'
    >
  >,
): Promise<UserSettings> {
  const current = await loadUserSettings(client, userId);
  const next: UserSettings = {
    ...current,
    ...patch,
    interaction_preference:
      (patch.interaction_preference ?? current.interaction_preference) === 'Voix'
        ? 'Voix'
        : 'Texte',
    updated_at: new Date().toISOString(),
  };

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('user_settings')
        .upsert(
          {
            user_id: userId,
            contextual_notifications_enabled:
              next.contextual_notifications_enabled,
            interaction_preference: next.interaction_preference,
            updated_at: next.updated_at,
          },
          { onConflict: 'user_id' },
        )
        .select(
          'user_id, contextual_notifications_enabled, interaction_preference, updated_at',
        )
        .single();

      if (!error && data) {
        const normalized = normalizeSettings(userId, data);
        await writeLocalSettings(normalized);
        return normalized;
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible d’enregistrer vos réglages.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible d’enregistrer vos réglages.');
      }
    }
  }

  await writeLocalSettings(next);
  return next;
}

export async function loadPreferenceProposals(
  client: UserSettingsClient,
  userId: string,
): Promise<PreferenceProposal[]> {
  if (!userId) return [];

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('user_preference_proposals')
        .select(
          'id, user_id, setting_key, proposed_value, explanation, status, created_at',
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data as PreferenceProposal[];
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de charger les préférences suggérées.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de charger les préférences suggérées.');
      }
    }
  }

  return [...(proposalsMemoryStore.get(userId) ?? [])];
}

export async function createPreferenceProposal(
  client: UserSettingsClient,
  userId: string,
  input: {
    setting_key: 'contextual_notifications_enabled' | 'interaction_preference';
    proposed_value: string;
    explanation: string;
  },
): Promise<PreferenceProposal> {
  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('user_preference_proposals')
        .insert({
          user_id: userId,
          setting_key: input.setting_key,
          proposed_value: input.proposed_value,
          explanation: input.explanation,
          status: 'pending',
        })
        .select(
          'id, user_id, setting_key, proposed_value, explanation, status, created_at',
        )
        .single();

      if (!error && data) {
        return data as PreferenceProposal;
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible d’enregistrer cette suggestion.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible d’enregistrer cette suggestion.');
      }
    }
  }

  localProposalCounter += 1;
  const proposal: PreferenceProposal = {
    id: `local-pref-prop-${localProposalCounter}`,
    user_id: userId,
    setting_key: input.setting_key,
    proposed_value: input.proposed_value,
    explanation: input.explanation,
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  const existing = proposalsMemoryStore.get(userId) ?? [];
  proposalsMemoryStore.set(userId, [proposal, ...existing]);
  return proposal;
}

async function updateProposalStatus(
  client: UserSettingsClient,
  userId: string,
  proposalId: string,
  status: PreferenceProposalStatus,
): Promise<PreferenceProposal | null> {
  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('user_preference_proposals')
        .update({ status })
        .eq('id', proposalId)
        .eq('user_id', userId)
        .select(
          'id, user_id, setting_key, proposed_value, explanation, status, created_at',
        )
        .single();

      if (!error && data) {
        return data as PreferenceProposal;
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de mettre à jour cette suggestion.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de mettre à jour cette suggestion.');
      }
    }
  }

  const list = proposalsMemoryStore.get(userId) ?? [];
  const index = list.findIndex((p) => p.id === proposalId);
  if (index === -1) return null;
  const updated = { ...list[index], status };
  const next = [...list];
  next[index] = updated;
  proposalsMemoryStore.set(userId, next);
  return updated;
}

export async function acceptPreferenceProposal(
  client: UserSettingsClient,
  userId: string,
  proposal: PreferenceProposal,
): Promise<UserSettings> {
  await updateProposalStatus(client, userId, proposal.id, 'accepted');
  if (proposal.setting_key === 'contextual_notifications_enabled') {
    return saveUserSettings(client, userId, {
      contextual_notifications_enabled: proposal.proposed_value === 'true',
    });
  }
  return saveUserSettings(client, userId, {
    interaction_preference:
      proposal.proposed_value === 'Voix' ? 'Voix' : 'Texte',
  });
}

export async function dismissPreferenceProposal(
  client: UserSettingsClient,
  userId: string,
  proposalId: string,
): Promise<void> {
  await updateProposalStatus(client, userId, proposalId, 'dismissed');
}
