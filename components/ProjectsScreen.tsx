import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadLifeDomains, type LifeDomain } from '../lib/life-domains';
import { loadProjects, saveProject, type Project, type ProjectInput, type ProjectStatus, type ProjectType } from '../lib/projects';
import ProjectRoadmap from './ProjectRoadmap';

interface Props { client: Pick<SupabaseClient, 'from' | 'rpc'>; onBack: () => void }
const types: ProjectType[] = ['À finalité', 'Continu'];
const statuses: ProjectStatus[] = ['Actif', 'Terminé'];

export default function ProjectsScreen({ client, onBack }: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [domains, setDomains] = useState<LifeDomain[]>([]);
  const [selected, setSelected] = useState<Project | null | undefined>();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(''), [description, setDescription] = useState('');
  const [type, setType] = useState<ProjectType>('À finalité'), [domainId, setDomainId] = useState('');
  const [importance, setImportance] = useState(''), [deadline, setDeadline] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Actif');
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const refresh = async () => {
    setLoading(true);
    try { const [p, d] = await Promise.all([loadProjects(client), loadLifeDomains(client)]); setProjects(p); setDomains(d); }
    catch (e) { setError(e instanceof Error ? e.message : 'Impossible de charger vos projets.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, [client]);
  const open = (project?: Project) => {
    setSelected(project ?? null); setTitle(project?.title ?? ''); setDescription(project?.description ?? '');
    setType(project?.type ?? types[0]); setDomainId(project?.life_domain_id ?? domains.find(d => d.is_active)?.id ?? '');
    setImportance(project?.importance ?? ''); setDeadline(project?.deadline ?? ''); setStatus(project?.status ?? 'Actif'); setError('');
    setEditing(!project);
  };
  const activeDomains = domains.filter(d => d.is_active);
  const choices = activeDomains.concat(selected && !selected.life_domain.is_active ? [selected.life_domain] : []);
  const submit = async () => {
    if (!selected && !activeDomains.length) { setError('Un domaine actif est nécessaire. Créez un domaine ou réactivez un domaine existant.'); return; }
    const domain = choices.find(d => d.id === domainId);
    if (!domain || (!domain.is_active && domain.id !== selected?.life_domain_id)) { setError('Choisissez un domaine actif.'); return; }
    setSaving(true); setError('');
    const input: ProjectInput = { title: title.trim(), description, type, life_domain_id: domainId, importance, deadline: deadline.trim() || null, status };
    try {
      const saved = await saveProject(client, input, selected?.id);
      await refresh();
      setSelected(saved);
      setEditing(false);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Impossible d’enregistrer ce projet.'); }
    finally { setSaving(false); }
  };
  return <View style={s.container}>
    <Pressable accessibilityRole="button" onPress={onBack}><Text>Retour</Text></Pressable>
    <Text style={s.heading}>Mes projets</Text>
    {selected === undefined ? <><Pressable accessibilityRole="button" onPress={() => open()} style={s.button}><Text style={s.buttonText}>Créer un projet</Text></Pressable>
      {loading ? <ActivityIndicator accessibilityLabel="Chargement des projets" /> : <ScrollView accessibilityLabel="Liste des projets">{projects.map(p => <Pressable key={p.id} accessibilityRole="button" onPress={() => open(p)} style={s.card}><Text style={s.heading}>{p.title}</Text><Text>{p.status}</Text></Pressable>)}{!projects.length ? <Text>Aucun projet pour le moment.</Text> : null}</ScrollView>}</>
    : selected && !editing ? <ScrollView accessibilityLabel="Fiche du projet">
      <Text style={s.heading}>{selected.title}</Text>
      <Text>Statut : {selected.status}</Text>
      <Text>Description : {selected.description || 'Aucune description'}</Text>
      <Text>Type : {selected.type}</Text>
      <Text>Domaine : {selected.life_domain.name}{selected.life_domain.is_active ? '' : ' — Désactivé'}</Text>
      <Text>Importance : {selected.importance || 'Non renseignée'}</Text>
      {selected.deadline ? <Text>Échéance : {selected.deadline}</Text> : <Text>Échéance : aucune</Text>}
      {selected.status === 'Actif' ? <ProjectRoadmap client={client} projectId={selected.id} /> : null}
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
      <Pressable accessibilityRole="button" onPress={() => setEditing(true)} style={s.button}><Text style={s.buttonText}>Modifier</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setSelected(undefined)}><Text>Retour à la liste</Text></Pressable>
    </ScrollView>
    : <ScrollView><Text style={s.heading}>{selected ? 'Modifier le projet' : 'Créer un projet'}</Text>
      {([['Titre', title, setTitle], ['Description', description, setDescription], ['Importance', importance, setImportance], ['Échéance (AAAA-MM-JJ)', deadline, setDeadline]] as const).map(([label, value, setter]) =>
        <TextInput key={label} accessibilityLabel={label} placeholder={label} value={value} onChangeText={setter} style={s.input} />)}
      <Text>Type</Text>{types.map(v => <Pressable key={v} accessibilityRole="button" onPress={() => setType(v)}><Text>{type === v ? '✓ ' : ''}{v}</Text></Pressable>)}
      <Text>Domaine</Text>{choices.map(d => <Pressable key={d.id} accessibilityRole="button" onPress={() => setDomainId(d.id)}><Text>{domainId === d.id ? '✓ ' : ''}{d.name}{d.is_active ? '' : ' — Désactivé'}</Text></Pressable>)}
      {!activeDomains.length && !selected ? <Text>Un projet ne peut pas être créé sans domaine actif. Créez un domaine ou réactivez un domaine existant.</Text> : null}
      <Text>Statut</Text>{statuses.map(v => <Pressable key={v} accessibilityRole="button" onPress={() => setStatus(v)}><Text>{status === v ? '✓ ' : ''}{v}</Text></Pressable>)}
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={saving || (!selected && !activeDomains.length)} onPress={submit} style={s.button}><Text style={s.buttonText}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => selected ? setEditing(false) : setSelected(undefined)}><Text>Annuler</Text></Pressable>
    </ScrollView>}
  </View>;
}
const s = StyleSheet.create({ container: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 480, padding: 24, backgroundColor: '#fff' }, heading: { fontSize: 20, fontWeight: '600' }, button: { minHeight: 44, justifyContent: 'center', padding: 12, marginVertical: 8, backgroundColor: '#1f4d3a' }, buttonText: { color: '#fff', textAlign: 'center' }, card: { padding: 14, borderBottomWidth: 1, borderColor: '#ddd' }, input: { minHeight: 48, borderWidth: 1, borderColor: '#777', borderRadius: 6, paddingHorizontal: 12, marginTop: 12 } });
