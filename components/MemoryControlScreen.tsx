import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  deleteMemoryAction,
  deleteMemoryCheckIn,
  deleteMemoryIdea,
  deleteMemoryProject,
  deleteMemoryRecommendationFeedback,
  loadUserMemorySnapshot,
  resetMemoryPreferences,
  updateMemoryAction,
  updateMemoryIdea,
  updateMemoryProject,
  updateMemoryRecommendationFeedbackReason,
  type UserMemoryClient,
  type UserMemorySnapshot,
} from '../lib/user-memory';

interface Props {
  client: UserMemoryClient;
  userId: string;
  onBack: () => void;
}

export default function MemoryControlScreen({ client, userId, onBack }: Props) {
  const [snapshot, setSnapshot] = useState<UserMemorySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<
    string | null
  >(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSnapshot(await loadUserMemorySnapshot(client, userId));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger votre mémoire utilisateur.',
      );
    } finally {
      setLoading(false);
    }
  }, [client, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runAction = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
      setEditingKey(null);
      setEditValue('');
      setConfirmDeleteProjectId(null);
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Opération impossible pour le moment.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Pressable accessibilityRole="button" onPress={onBack} style={styles.backButton}>
        <Text style={styles.backButtonText}>Retour aux réglages</Text>
      </Pressable>
      <Text style={styles.title}>Mémoire durable & contrôle</Text>
      <Text style={styles.subtitle}>
        Consultez, corrigez ou supprimez définitivement toute donnée mémorisée.
      </Text>

      {loading ? (
        <ActivityIndicator accessibilityLabel="Chargement de la mémoire" />
      ) : null}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}

      {!loading && snapshot ? (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Projets ({snapshot.projects.length})</Text>
            {snapshot.projects.map((p) => (
              <View key={p.id} style={styles.item}>
                <Text style={styles.itemTitle}>{p.title} ({p.status})</Text>
                {editingKey === `project:${p.id}` ? (
                  <>
                    <TextInput
                      accessibilityLabel={`Modifier le titre de ${p.title}`}
                      onChangeText={setEditValue}
                      style={styles.input}
                      value={editValue}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() =>
                          updateMemoryProject(client, p.id, { title: editValue }),
                        )
                      }
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>Enregistrer</Text>
                    </Pressable>
                  </>
                ) : (
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setEditingKey(`project:${p.id}`);
                        setEditValue(p.title);
                      }}
                      style={styles.pillButton}
                    >
                      <Text style={styles.pillButtonText}>Corriger</Text>
                    </Pressable>
                    {confirmDeleteProjectId === p.id ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          void runAction(() => deleteMemoryProject(client, p.id))
                        }
                        style={styles.dangerPill}
                      >
                        <Text style={styles.danger}>Confirmer la suppression</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmDeleteProjectId(p.id)}
                        style={styles.dangerPill}
                      >
                        <Text style={styles.danger}>Supprimer</Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Actions terminées ({snapshot.completedActions.length})
            </Text>
            {snapshot.completedActions.map((a) => (
              <View key={a.id} style={styles.item}>
                <Text style={styles.itemTitle}>{a.title}</Text>
                {editingKey === `action:${a.id}` ? (
                  <>
                    <TextInput
                      accessibilityLabel={`Modifier l’action ${a.title}`}
                      onChangeText={setEditValue}
                      style={styles.input}
                      value={editValue}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() =>
                          updateMemoryAction(client, a.id, { title: editValue }),
                        )
                      }
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>Enregistrer</Text>
                    </Pressable>
                  </>
                ) : (
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setEditingKey(`action:${a.id}`);
                        setEditValue(a.title);
                      }}
                      style={styles.pillButton}
                    >
                      <Text style={styles.pillButtonText}>Corriger</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() => deleteMemoryAction(client, a.id))
                      }
                      style={styles.dangerPill}
                    >
                      <Text style={styles.danger}>Supprimer</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Refus d’actions ({snapshot.refusedActions.length})
            </Text>
            {snapshot.refusedActions.map((a) => (
              <View key={a.id} style={styles.item}>
                <Text style={styles.itemTitle}>{a.title}</Text>
                {a.rejection_reason ? (
                  <Text style={styles.meta}>Motif : {a.rejection_reason}</Text>
                ) : null}
                {editingKey === `refusal:${a.id}` ? (
                  <>
                    <TextInput
                      accessibilityLabel="Modifier le motif du refus"
                      onChangeText={setEditValue}
                      style={styles.input}
                      value={editValue}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() =>
                          updateMemoryAction(client, a.id, {
                            rejection_reason: editValue,
                          }),
                        )
                      }
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>Enregistrer</Text>
                    </Pressable>
                  </>
                ) : (
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setEditingKey(`refusal:${a.id}`);
                        setEditValue(a.rejection_reason ?? '');
                      }}
                      style={styles.pillButton}
                    >
                      <Text style={styles.pillButtonText}>Corriger le motif</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() => deleteMemoryAction(client, a.id))
                      }
                      style={styles.dangerPill}
                    >
                      <Text style={styles.danger}>Supprimer</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Retours de recommandation projet ({snapshot.recommendationFeedback.length})
            </Text>
            {snapshot.recommendationFeedback.map((fb) => (
              <View key={fb.id} style={styles.item}>
                <Text style={styles.itemTitle}>
                  {fb.feedback_type === 'dismissed'
                    ? 'Recommandation ignorée'
                    : 'Choix alternatif'}
                </Text>
                {fb.reason ? (
                  <Text style={styles.meta}>Motif : {fb.reason}</Text>
                ) : null}
                {editingKey === `fb:${fb.id}` ? (
                  <>
                    <TextInput
                      accessibilityLabel="Modifier le motif du retour"
                      onChangeText={setEditValue}
                      style={styles.input}
                      value={editValue}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() =>
                          updateMemoryRecommendationFeedbackReason(
                            client,
                            fb.id,
                            editValue,
                          ),
                        )
                      }
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>Enregistrer</Text>
                    </Pressable>
                  </>
                ) : (
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setEditingKey(`fb:${fb.id}`);
                        setEditValue(fb.reason ?? '');
                      }}
                      style={styles.pillButton}
                    >
                      <Text style={styles.pillButtonText}>Corriger</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() =>
                          deleteMemoryRecommendationFeedback(client, fb.id),
                        )
                      }
                      style={styles.dangerPill}
                    >
                      <Text style={styles.danger}>Supprimer ce retour</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Idées mises de côté ({snapshot.sidelinedIdeas.length})
            </Text>
            {snapshot.sidelinedIdeas.map((idea) => (
              <View key={idea.id} style={styles.item}>
                <Text style={styles.itemTitle}>{idea.content}</Text>
                {editingKey === `idea:${idea.id}` ? (
                  <>
                    <TextInput
                      accessibilityLabel="Modifier le texte de l’idée"
                      onChangeText={setEditValue}
                      style={styles.input}
                      value={editValue}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() =>
                          updateMemoryIdea(client, idea.id, editValue),
                        )
                      }
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>Enregistrer</Text>
                    </Pressable>
                  </>
                ) : (
                  <View style={styles.row}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setEditingKey(`idea:${idea.id}`);
                        setEditValue(idea.content);
                      }}
                      style={styles.pillButton}
                    >
                      <Text style={styles.pillButtonText}>Corriger</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        void runAction(() => deleteMemoryIdea(client, idea.id))
                      }
                      style={styles.dangerPill}
                    >
                      <Text style={styles.danger}>Supprimer</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Check-ins énergie ({snapshot.checkIns.length})
            </Text>
            {snapshot.checkIns.map((ci) => (
              <View key={ci.id} style={styles.item}>
                <Text style={styles.itemTitle}>
                  Énergie {ci.energy}/5 — {ci.mental_states.join(', ')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    void runAction(() => deleteMemoryCheckIn(client, ci.id))
                  }
                  style={styles.dangerPill}
                >
                  <Text style={styles.danger}>Supprimer</Text>
                </Pressable>
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Préférences mémorisées</Text>
            <Text style={styles.meta}>
              Notifications contextuelles :{' '}
              {snapshot.settings.contextual_notifications_enabled
                ? 'Activées'
                : 'Désactivées'}
            </Text>
            <Text style={styles.meta}>
              Mode d’interaction préféré : {snapshot.settings.interaction_preference}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void runAction(async () => {
                  await resetMemoryPreferences(client, userId);
                })
              }
              style={styles.smallBtn}
            >
              <Text style={styles.smallBtnText}>Réinitialiser les préférences</Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F4F6F1',
  },
  container: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 32,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    marginBottom: 8,
  },
  backButtonText: { color: '#1B4D3E', fontWeight: '600', fontSize: 14 },
  title: { fontSize: 22, fontWeight: '700', color: '#16231D', marginTop: 4 },
  subtitle: { fontSize: 14, color: '#52635A', marginTop: 4, marginBottom: 12, lineHeight: 20 },
  section: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#1B4D3E' },
  item: { paddingVertical: 10, borderBottomWidth: 1, borderColor: '#E7EEE8' },
  itemTitle: { fontSize: 14, fontWeight: '600', color: '#16231D' },
  meta: { fontSize: 13, color: '#52635A', marginTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  pillButton: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  pillButtonText: { color: '#1B4D3E', fontWeight: '600', fontSize: 13 },
  dangerPill: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5C3C3',
    backgroundColor: '#FDF4F4',
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  danger: { color: '#9B2C2C', fontWeight: '600', fontSize: 13 },
  input: {
    minHeight: 44,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 8,
    color: '#16231D',
  },
  smallBtn: {
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 14,
  },
  smallBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  error: { color: '#9B2C2C', marginTop: 8 },
});
