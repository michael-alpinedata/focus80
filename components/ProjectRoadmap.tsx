import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { completeProjectStep, loadProjectProgress, loadProjectSteps, reorderProjectSteps, saveProjectStep, type ProjectStep, type StepStatus } from '../lib/project-steps';

interface Props { client: Pick<SupabaseClient, 'from' | 'rpc'>; projectId: string }
const statuses: StepStatus[] = ['À venir', 'En cours', 'Terminée'];

export default function ProjectRoadmap({ client, projectId }: Props) {
  const [steps, setSteps] = useState<ProjectStep[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [editing, setEditing] = useState<ProjectStep | null | undefined>();
  const [name, setName] = useState(''), [description, setDescription] = useState(''), [milestone, setMilestone] = useState(''), [status, setStatus] = useState<StepStatus>('À venir');
  const [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const [nextSteps, nextProgress] = await Promise.all([
        loadProjectSteps(client, projectId),
        loadProjectProgress(client, projectId),
      ]);
      setSteps(nextSteps);
      setProgress(nextProgress);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Impossible de charger le parcours.'); }
    finally { setLoading(false); }
  }, [client, projectId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const open = (step?: ProjectStep) => { setEditing(step ?? null); setName(step?.name ?? ''); setDescription(step?.description ?? ''); setMilestone(step?.milestone_date ?? ''); setStatus(step?.status ?? 'À venir'); setError(''); };
  const save = async () => {
    try {
      await saveProjectStep(client, { project_id: projectId, name, description, milestone_date: milestone, status }, editing?.id);
      setEditing(undefined); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Impossible d’enregistrer cette étape.'); }
  };
  const move = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= steps.length || steps[index].status === 'Terminée' || steps[target].status === 'Terminée') return;
    const reordered = [...steps]; [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    try { await reorderProjectSteps(client, projectId, reordered.map(step => step.id)); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Impossible de réordonner le parcours.'); }
  };
  return <View style={styles.box}>
    <Text style={styles.heading}>Parcours du projet</Text>
    {progress !== null ? <Text>Progression : {Math.round(progress)} %</Text> : null}
    <Pressable accessibilityRole="button" onPress={() => open()}><Text>Ajouter une étape</Text></Pressable>
    {loading ? <ActivityIndicator accessibilityLabel="Chargement du parcours" /> : <ScrollView accessibilityLabel="Parcours du projet">
      {steps.map((step, index) => <View key={step.id} style={styles.step}>
        <Text style={styles.title}>{step.name} — {step.status}</Text>
        {step.description ? <Text>{step.description}</Text> : null}
        {step.milestone_date ? <Text>Jalon : {step.milestone_date}</Text> : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Monter ${step.name}`} onPress={() => void move(index, -1)}><Text>Monter</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Descendre ${step.name}`} onPress={() => void move(index, 1)}><Text>Descendre</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => open(step)}><Text>Modifier</Text></Pressable>
          {step.status !== 'Terminée' ? <Pressable accessibilityRole="button" onPress={async () => { try { await completeProjectStep(client, step); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : 'Impossible de terminer cette étape.'); } }}><Text>Terminer</Text></Pressable> : null}
        </View>
      </View>)}
      {!steps.length ? <Text>Aucune étape pour le moment.</Text> : null}
    </ScrollView>}
    {editing !== undefined ? <View>
      <Text style={styles.heading}>{editing ? 'Modifier l’étape' : 'Nouvelle étape'}</Text>
      <TextInput accessibilityLabel="Nom de l’étape" placeholder="Nom de l’étape" value={name} onChangeText={setName} style={styles.input} />
      <TextInput accessibilityLabel="Description de l’étape (facultative)" placeholder="Description (facultative)" value={description} onChangeText={setDescription} style={styles.input} />
      <TextInput accessibilityLabel="Jalon (AAAA-MM-JJ, facultatif)" placeholder="Jalon (AAAA-MM-JJ, facultatif)" value={milestone} onChangeText={setMilestone} style={styles.input} />
      {statuses.map(value => <Pressable key={value} accessibilityRole="button" onPress={() => setStatus(value)}><Text>{status === value ? '✓ ' : ''}{value}</Text></Pressable>)}
      <Pressable accessibilityRole="button" onPress={() => void save()}><Text>Enregistrer l’étape</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setEditing(undefined)}><Text>Annuler</Text></Pressable>
    </View> : null}
    {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
  </View>;
}
const styles = StyleSheet.create({ box: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderColor: '#ddd' }, heading: { fontSize: 18, fontWeight: '600', marginVertical: 8 }, title: { fontWeight: '600' }, step: { paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee' }, actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingVertical: 8 }, input: { minHeight: 44, borderWidth: 1, borderColor: '#777', borderRadius: 6, paddingHorizontal: 10, marginVertical: 6 } });
