import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  closeProjectCycle,
  createProjectCycle,
  loadProjectCycles,
  type ProjectCycle,
  type ProjectCyclesClient,
} from '../lib/project-cycles';

interface Props {
  client: ProjectCyclesClient;
  projectId: string;
}

export default function ProjectCyclesPanel({ client, projectId }: Props) {
  const [cycles, setCycles] = useState<ProjectCycle[]>([]);
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setCycles(await loadProjectCycles(client, projectId));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger les cycles.',
      );
    }
  }, [client, projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activeCycle = cycles.find((c) => c.status === 'Actif') ?? null;
  const completedCycles = cycles.filter((c) => c.status === 'Terminé');

  const handleCreate = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await createProjectCycle(client, projectId, {
        title,
        targetDate: targetDate.trim() || null,
      });
      setTitle('');
      setTargetDate('');
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de créer ce cycle.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClose = async (cycleId: string) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await closeProjectCycle(client, projectId, cycleId);
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de clôturer ce cycle.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Cycles du projet continu</Text>
      {activeCycle ? (
        <View style={styles.card}>
          <Text style={styles.title}>
            Cycle {activeCycle.cycle_number} (Actif) : {activeCycle.title}
          </Text>
          {activeCycle.target_date ? (
            <Text style={styles.meta}>
              Échéance indicative : {activeCycle.target_date}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void handleClose(activeCycle.id)}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryText}>Clôturer ce cycle</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.meta}>
            Démarrez un nouveau cycle intermédiaire (sans date de fin imposée pour le projet) :
          </Text>
          <TextInput
            accessibilityLabel="Objectif du cycle"
            onChangeText={setTitle}
            placeholder="Titre ou objectif du cycle"
            style={styles.input}
            value={title}
          />
          <TextInput
            accessibilityLabel="Date cible facultative du cycle"
            onChangeText={setTargetDate}
            placeholder="Date cible facultative (AAAA-MM-JJ)"
            style={styles.input}
            value={targetDate}
          />
          <Pressable
            accessibilityRole="button"
            disabled={saving || !title.trim()}
            onPress={() => void handleCreate()}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryText}>Démarrer un cycle</Text>
          </Pressable>
        </View>
      )}

      {completedCycles.length > 0 ? (
        <View style={styles.history}>
          <Text style={styles.sectionTitle}>Historique des cycles terminés</Text>
          {completedCycles.map((cycle) => (
            <Text key={cycle.id} style={styles.meta}>
              Cycle {cycle.cycle_number} — {cycle.title} (Terminé)
            </Text>
          ))}
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
  },
  heading: { fontSize: 16, fontWeight: '700', color: '#16231D' },
  card: { marginTop: 8 },
  title: { fontSize: 15, fontWeight: '600', color: '#1B4D3E' },
  meta: { fontSize: 13, color: '#52635A', marginTop: 4 },
  form: { marginTop: 8 },
  input: {
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 8,
    color: '#16231D',
  },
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
  history: { marginTop: 12 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#2A3A32' },
  error: { color: '#9B2C2C', marginTop: 8 },
});
