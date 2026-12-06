import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  acceptPreferenceProposal,
  dismissPreferenceProposal,
  loadPreferenceProposals,
  loadUserSettings,
  saveUserSettings,
  type InteractionPreference,
  type PreferenceProposal,
  type UserSettings,
  type UserSettingsClient,
} from '../lib/user-settings';

interface Props {
  client: UserSettingsClient;
  userId: string;
  userEmail: string;
  busy?: boolean;
  onOpenDomains: () => void;
  onOpenCheckIn: () => void;
  onOpenMemoryControl: () => void;
  onSignOut: () => void | Promise<void>;
}

export default function SettingsScreen({
  client,
  userId,
  userEmail,
  busy = false,
  onOpenDomains,
  onOpenCheckIn,
  onOpenMemoryControl,
  onSignOut,
}: Props) {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [proposals, setProposals] = useState<PreferenceProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextSettings, nextProposals] = await Promise.all([
        loadUserSettings(client, userId),
        loadPreferenceProposals(client, userId),
      ]);
      setSettings(nextSettings);
      setProposals(nextProposals.filter((p) => p.status === 'pending'));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger les réglages.',
      );
    } finally {
      setLoading(false);
    }
  }, [client, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggleNotifications = async () => {
    if (!settings || saving) return;
    setSaving(true);
    setError('');
    try {
      const updated = await saveUserSettings(client, userId, {
        contextual_notifications_enabled:
          !settings.contextual_notifications_enabled,
      });
      setSettings(updated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer ce réglage.',
      );
    } finally {
      setSaving(false);
    }
  };

  const selectInteractionPreference = async (pref: InteractionPreference) => {
    if (!settings || saving) return;
    setSaving(true);
    setError('');
    try {
      const updated = await saveUserSettings(client, userId, {
        interaction_preference: pref,
      });
      setSettings(updated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer ce réglage.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAcceptProposal = async (proposal: PreferenceProposal) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const updated = await acceptPreferenceProposal(client, userId, proposal);
      setSettings(updated);
      setProposals((prev) => prev.filter((item) => item.id !== proposal.id));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’appliquer cet ajustement.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDismissProposal = async (proposalId: string) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await dismissPreferenceProposal(client, userId, proposalId);
      setProposals((prev) => prev.filter((item) => item.id !== proposalId));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’ignorer cette suggestion.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Réglages</Text>
      <Text style={styles.subtitle}>Connecté avec {userEmail}</Text>

      {loading ? (
        <ActivityIndicator accessibilityLabel="Chargement des réglages" />
      ) : null}

      {settings ? (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Notifications contextuelles</Text>
            <Text style={styles.meta}>
              Propositions douces (reprise après interruption, sans aucun rappel système de check-in).
            </Text>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{
                checked: settings.contextual_notifications_enabled,
              }}
              disabled={saving}
              onPress={() => void toggleNotifications()}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryText}>
                Notifications contextuelles :{' '}
                {settings.contextual_notifications_enabled
                  ? 'Activées'
                  : 'Désactivées'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Interaction Texte ou Voix</Text>
            <Text style={styles.meta}>
              La saisie texte reste toujours disponible sur mobile et navigateur.
            </Text>
            <View style={styles.row}>
              {(['Texte', 'Voix'] as InteractionPreference[]).map((choice) => {
                const selected = settings.interaction_preference === choice;
                return (
                  <Pressable
                    key={choice}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={saving}
                    onPress={() => void selectInteractionPreference(choice)}
                    style={[
                      styles.choiceBtn,
                      selected && styles.choiceBtnSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        selected && styles.choiceTextSelected,
                      ]}
                    >
                      {selected ? '✓ ' : ''}
                      {choice}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {proposals.length > 0 ? (
            <View style={styles.proposalCard}>
              <Text style={styles.sectionTitle}>
                Ajustement de préférence proposé par l’IA
              </Text>
              {proposals.map((prop) => (
                <View key={prop.id} style={styles.proposalItem}>
                  <Text style={styles.meta}>{prop.explanation}</Text>
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving}
                      onPress={() => void handleAcceptProposal(prop)}
                      style={styles.primaryButton}
                    >
                      <Text style={styles.primaryText}>Accepter</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving}
                      onPress={() => void handleDismissProposal(prop.id)}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryText}>Refuser</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Raccourcis et données personnelles</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenDomains}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryText}>Gérer mes domaines</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenCheckIn}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryText}>Check-in énergie</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenMemoryControl}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryText}>
            Gérer ma mémoire durable (#26)
          </Text>
        </Pressable>
      </View>

      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void onSignOut()}
        style={[styles.primaryButton, busy && styles.disabled]}
      >
        <Text style={styles.primaryText}>
          {busy ? 'Déconnexion…' : 'Se déconnecter'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 32,
    backgroundColor: '#F4F6F1',
  },
  title: { fontSize: 24, fontWeight: '700', color: '#16231D' },
  subtitle: { fontSize: 14, color: '#52635A', marginTop: 4, marginBottom: 14, lineHeight: 20 },
  card: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    marginBottom: 12,
  },
  proposalCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#C1D8C9',
    backgroundColor: '#F3F8F4',
    marginBottom: 12,
  },
  proposalItem: { marginTop: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#1B4D3E' },
  meta: { fontSize: 13, color: '#52635A', marginTop: 4 },
  row: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  choiceBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  choiceBtnSelected: { borderColor: '#1B4D3E', backgroundColor: '#E5F0EA' },
  choiceText: { color: '#16231D', fontWeight: '600' },
  choiceTextSelected: { color: '#1B4D3E', fontWeight: '700' },
  primaryButton: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: 10,
  },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 10,
  },
  secondaryText: { color: '#1B4D3E', fontWeight: '600' },
  disabled: { opacity: 0.55 },
  error: { color: '#9B2C2C', marginTop: 8 },
});
