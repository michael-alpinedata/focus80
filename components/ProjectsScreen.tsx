import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadLifeDomains, type LifeDomain } from '../lib/life-domains';
import {
  loadProjects,
  resolveImportanceForSave,
  saveProject,
  type ProjectImportance,
  type Project,
  type ProjectInput,
  type ProjectStatus,
  type ProjectType,
} from '../lib/projects';
import {
  requestProjectIntake,
  type IntakeMessage,
  type ProjectProposal,
} from '../lib/project-intake';
import { loadCombinedProjectProgress } from '../lib/project-progress';
import {
  loadTodayRestDay,
  toLocalDateString,
  type RestDayRecord,
} from '../lib/project-recommendation';
import {
  applyRestRescheduleSelections,
  requestRestDayReschedule,
  type RestRescheduleResult,
} from '../lib/project-roadmap-extensions';
import { loadProjectSteps } from '../lib/project-steps';
import ProjectCyclesPanel from './ProjectCyclesPanel';
import ProjectHistoryPanel from './ProjectHistoryPanel';
import ProjectRoadmap from './ProjectRoadmap';
import VoiceAssistantBar from './VoiceAssistantBar';

interface Props {
  client: Pick<SupabaseClient, 'from' | 'rpc' | 'functions'>;
  onBack: () => void;
  initialSelectedProjectId?: string;
  initialCreateMode?: 'none' | 'guided' | 'manual';
}

const types: ProjectType[] = ['À finalité', 'Continu'];
const statuses: ProjectStatus[] = ['Actif', 'Terminé'];
const importanceChoices: ProjectImportance[] = [
  'Secondaire',
  'Important',
  'Prioritaire',
];

export default function ProjectsScreen({
  client,
  onBack,
  initialSelectedProjectId,
  initialCreateMode = 'none',
}: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [domains, setDomains] = useState<LifeDomain[]>([]);
  const [selected, setSelected] = useState<Project | null | undefined>();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<ProjectType | ''>('');
  const [domainId, setDomainId] = useState('');
  const [importance, setImportance] = useState('');
  const [importanceTouched, setImportanceTouched] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Actif');
  const [intakeStarted, setIntakeStarted] = useState(false);
  const [intakeAnswer, setIntakeAnswer] = useState('');
  const [conversation, setConversation] = useState<IntakeMessage[]>([]);
  const [assistantMessage, setAssistantMessage] = useState('');
  const [proposal, setProposal] = useState<ProjectProposal | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [progressByProject, setProgressByProject] = useState<
    Record<string, number>
  >({});
  const [restDayToday, setRestDayToday] = useState<RestDayRecord | null>(null);
  const [rescheduleProposal, setRescheduleProposal] =
    useState<RestRescheduleResult | null>(null);
  const [rescheduleBusy, setRescheduleBusy] = useState(false);
  const [rescheduleError, setRescheduleError] = useState('');

  const refresh = async () => {
    setLoading(true);
    try {
      const [nextProjects, nextDomains] = await Promise.all([
        loadProjects(client),
        loadLifeDomains(client),
      ]);
      setProjects(nextProjects);
      setDomains(nextDomains);
      if (typeof loadTodayRestDay === 'function') {
        void loadTodayRestDay(client)
          .then((nextRestDay) => setRestDayToday(nextRestDay))
          .catch(() => setRestDayToday(null));
      }
      if (typeof loadCombinedProjectProgress === 'function' && nextProjects.length) {
        void Promise.all(
          nextProjects.map(async (proj) => [
            proj.id,
            await loadCombinedProjectProgress(client, proj.id).catch(() => 0),
          ]),
        ).then((entries) => {
          setProgressByProject(Object.fromEntries(entries));
        });
      }
      if (initialSelectedProjectId) {
        const match = nextProjects.find((p) => p.id === initialSelectedProjectId);
        if (match) {
          setSelected(match);
          setEditing(false);
        }
      } else if (initialCreateMode === 'guided' || initialCreateMode === 'manual') {
        setSelected(null);
        setDomainId(nextDomains.find((d) => d.is_active)?.id ?? '');
        setStatus('Actif');
        setEditing(true);
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Impossible de charger vos projets.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [client]);

  const open = (project?: Project) => {
    setSelected(project ?? null);
    setTitle(project?.title ?? '');
    setDescription(project?.description ?? '');
    setType(project?.type ?? '');
    setDomainId(
      project?.life_domain_id ?? domains.find((domain) => domain.is_active)?.id ?? '',
    );
    setImportance(project?.importance ?? '');
    setImportanceTouched(false);
    setDeadline(project?.deadline ?? '');
    setStatus(project?.status ?? 'Actif');
    setIntakeStarted(false);
    setIntakeAnswer('');
    setConversation([]);
    setAssistantMessage('');
    setProposal(null);
    setError('');
    setEditing(!project);
  };

  const activeDomains = domains.filter((domain) => domain.is_active);
  const choices = activeDomains.concat(
    selected && !selected.life_domain.is_active ? [selected.life_domain] : [],
  );

  const continueIntake = async (message: string) => {
    setSaving(true);
    setError('');
    try {
      const result = await requestProjectIntake(client, message, conversation);
      setAssistantMessage(result.assistant_message);
      setConversation((previous) => [
        ...previous,
        { role: 'user', content: message.trim() },
        { role: 'assistant', content: result.assistant_message },
      ]);
      if (result.proposal) {
        setProposal(result.proposal);
        setTitle(result.proposal.title ?? '');
        setDescription(result.proposal.description ?? '');
        setType(result.proposal.type ?? '');
        setImportance(result.proposal.importance ?? '');
        setImportanceTouched(false);
        setDeadline(result.proposal.deadline ?? '');
        setIntakeAnswer('');
      } else {
        setIntakeStarted(true);
        setIntakeAnswer('');
      }
    } catch (intakeError) {
      setError(
        intakeError instanceof Error
          ? intakeError.message
          : 'Impossible de continuer le guidage pour le moment.',
      );
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!selected && !proposal) return;
    if (!selected && !activeDomains.length) {
      setError('Un domaine actif est nécessaire. Créez un domaine ou réactivez un domaine existant.');
      return;
    }
    const domain = choices.find((item) => item.id === domainId);
    if (!domain || (!domain.is_active && domain.id !== selected?.life_domain_id)) {
      setError('Choisissez un domaine actif.');
      return;
    }
    if (!type) {
      setError('Choisissez un type de projet.');
      return;
    }

    setSaving(true);
    setError('');
    const input: ProjectInput = {
      title: title.trim(),
      description,
      type,
      life_domain_id: domainId,
      importance: resolveImportanceForSave(
        selected?.importance,
        importance,
        importanceTouched,
      ),
      deadline: deadline.trim() || null,
      status,
    };
    try {
      const saved = await saveProject(client, input, selected?.id);
      await refresh();
      setSelected(saved);
      setEditing(false);
      setProposal(null);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible d’enregistrer ce projet.',
      );
    } finally {
      setSaving(false);
    }
  };

  const selectImportance = (value: string) => {
    setImportance(value);
    setImportanceTouched(true);
  };

  const renderImportanceChoices = () => (
    <View>
      <Text style={s.label}>Importance (facultative)</Text>
      {selected &&
      !importanceTouched &&
      importance !== '' &&
      !importanceChoices.includes(importance as ProjectImportance) ? (
        <Text style={s.helper}>
          Valeur actuelle conservée sans classement : {importance}. Choisissez une option uniquement si vous souhaitez la modifier.
        </Text>
      ) : null}
      {importanceChoices.map((choice) => {
        const isSelected = importance === choice;
        return (
          <Pressable
            key={choice}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => selectImportance(choice)}
            style={[s.choiceCard, isSelected && s.choiceCardSelected]}
          >
            <Text style={[s.choice, isSelected && s.choiceSelected]}>
              {isSelected ? '✓ ' : '○ '}
              {choice}
            </Text>
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: importance === '' }}
        onPress={() => selectImportance('')}
        style={[s.choiceCard, importance === '' && s.choiceCardSelected]}
      >
        <Text style={[s.choice, importance === '' && s.choiceSelected]}>
          {importance === '' ? '✓ ' : '○ '}
          Aucune (neutre)
        </Text>
      </Pressable>
    </View>
  );

  const renderProjectFields = () => (
    <>
      <TextInput
        accessibilityLabel="Titre"
        onChangeText={setTitle}
        placeholder="Titre"
        style={s.input}
        value={title}
      />
      <TextInput
        accessibilityLabel="Description"
        multiline
        onChangeText={setDescription}
        placeholder="Description"
        style={[s.input, s.multiline]}
        value={description}
      />
      <Text style={s.label}>Type</Text>
      {types.map((value) => {
        const isSelected = type === value;
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => setType(value)}
            style={[s.choiceCard, isSelected && s.choiceCardSelected]}
          >
            <Text style={[s.choice, isSelected && s.choiceSelected]}>
              {isSelected ? '✓ ' : '○ '}
              {value}
            </Text>
          </Pressable>
        );
      })}
      {renderImportanceChoices()}
      {proposal?.importance_justification ? (
        <Text style={s.helper}>
          Pourquoi cette importance : {proposal.importance_justification}
        </Text>
      ) : null}
      <TextInput
        accessibilityLabel="Échéance (AAAA-MM-JJ)"
        onChangeText={setDeadline}
        placeholder="Échéance facultative (AAAA-MM-JJ)"
        style={s.input}
        value={deadline}
      />
      <Text style={s.helper}>L’échéance est facultative et indépendante de l’importance.</Text>
      <Text style={s.label}>Domaine</Text>
      {choices.map((domain) => {
        const isSelected = domainId === domain.id;
        return (
          <Pressable
            key={domain.id}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => setDomainId(domain.id)}
            style={[s.choiceCard, isSelected && s.choiceCardSelected]}
          >
            <Text style={[s.choice, isSelected && s.choiceSelected]}>
              {isSelected ? '✓ ' : '○ '}
              {domain.name}
              {domain.is_active ? '' : ' — Désactivé'}
            </Text>
          </Pressable>
        );
      })}
      {!activeDomains.length && !selected ? (
        <Text style={s.helper}>Un projet ne peut pas être créé sans domaine actif. Créez un domaine ou réactivez un domaine existant.</Text>
      ) : null}
      {selected ? (
        <>
          <Text style={s.label}>Statut</Text>
          {statuses.map((value) => {
            const isSelected = status === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => setStatus(value)}
                style={[s.choiceCard, isSelected && s.choiceCardSelected]}
              >
                <Text style={[s.choice, isSelected && s.choiceSelected]}>
                  {isSelected ? '✓ ' : '○ '}
                  {value}
                </Text>
              </Pressable>
            );
          })}
        </>
      ) : null}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={s.error}>
          {error}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={saving || (!selected && !activeDomains.length)}
        onPress={submit}
        style={s.button}
      >
        <Text style={s.buttonText}>
          {saving
            ? 'Enregistrement…'
            : selected
              ? 'Enregistrer les modifications'
              : 'Confirmer et créer le projet'}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (selected) setEditing(false);
          else setSelected(undefined);
        }}
        style={s.secondaryButton}
      >
        <Text style={s.secondaryButtonText}>Annuler</Text>
      </Pressable>
    </>
  );

  const requestRestReschedule = async () => {
    if (!restDayToday || rescheduleBusy) return;
    setRescheduleBusy(true);
    setRescheduleError('');
    try {
      const activeList = projects.filter((p) => p.status === 'Actif');
      const withSteps = await Promise.all(
        activeList.map(async (project) => ({
          project,
          steps: await loadProjectSteps(client, project.id).catch(() => []),
        })),
      );
      setRescheduleProposal(
        await requestRestDayReschedule(
          client,
          restDayToday.rest_date || toLocalDateString(),
          withSteps,
        ),
      );
    } catch (err) {
      setRescheduleError(
        err instanceof Error
          ? err.message
          : 'Impossible de recalculer les échéances.',
      );
    } finally {
      setRescheduleBusy(false);
    }
  };

  const acceptRestReschedule = async () => {
    if (!rescheduleProposal || rescheduleBusy) return;
    setRescheduleBusy(true);
    setRescheduleError('');
    try {
      await applyRestRescheduleSelections(client, rescheduleProposal.changes);
      setRescheduleProposal(null);
      await refresh();
    } catch (err) {
      setRescheduleError(
        err instanceof Error
          ? err.message
          : 'Impossible d’appliquer ces nouvelles dates.',
      );
    } finally {
      setRescheduleBusy(false);
    }
  };

  const domainGroups = Array.from(
    projects.reduce((map, project) => {
      const domainName = project.life_domain?.name ?? 'Autre';
      const existing = map.get(domainName) ?? { active: [], completed: [] };
      if (project.status === 'Actif') existing.active.push(project);
      else existing.completed.push(project);
      map.set(domainName, existing);
      return map;
    }, new Map<string, { active: Project[]; completed: Project[] }>()),
  );

  return (
    <View style={s.container}>
      <Pressable
        accessibilityRole="button"
        onPress={onBack}
        style={s.backButton}
      >
        <Text style={s.secondaryButtonText}>Retour</Text>
      </Pressable>
      <Text style={s.heading}>Mes projets</Text>
      {selected === undefined ? (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => open()}
            style={s.button}
          >
            <Text style={s.buttonText}>Créer un projet</Text>
          </Pressable>
          {restDayToday && !rescheduleProposal ? (
            <View style={s.card}>
              <Text>Journée de repos enregistrée : vous pouvez réajuster les échéances concernées si besoin.</Text>
              <Pressable
                accessibilityRole="button"
                disabled={rescheduleBusy}
                onPress={() => void requestRestReschedule()}
                style={s.button}
              >
                <Text style={s.buttonText}>
                  {rescheduleBusy ? 'Calcul…' : 'Réajuster mes dates après repos'}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {rescheduleProposal ? (
            <View style={s.card}>
              <Text style={s.heading}>Réajustement proposé après repos</Text>
              <Text>{rescheduleProposal.assistant_message}</Text>
              {rescheduleProposal.changes.map((item) => (
                <View key={item.project_id} style={{ marginTop: 8 }}>
                  <Text style={s.label}>{item.project_title}</Text>
                  {item.current_deadline ? (
                    <Text>
                      Échéance : {item.current_deadline} → {item.proposed_deadline ?? item.current_deadline}
                    </Text>
                  ) : null}
                  {item.steps.map((st) => (
                    <Text key={st.step_id}>
                      {st.step_name} : {st.current_milestone} → {st.proposed_milestone ?? st.current_milestone}
                    </Text>
                  ))}
                </View>
              ))}
              {rescheduleProposal.changes.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={rescheduleBusy}
                  onPress={() => void acceptRestReschedule()}
                  style={s.button}
                >
                  <Text style={s.buttonText}>Accepter les nouvelles dates</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => setRescheduleProposal(null)}
                style={s.secondaryButton}
              >
                <Text style={s.secondaryButtonText}>Conserver mes dates actuelles</Text>
              </Pressable>
            </View>
          ) : null}
          {rescheduleError ? (
            <Text accessibilityLiveRegion="polite" style={s.error}>
              {rescheduleError}
            </Text>
          ) : null}
          {loading ? (
            <ActivityIndicator accessibilityLabel="Chargement des projets" />
          ) : (
            <ScrollView accessibilityLabel="Liste des projets">
              {domainGroups.map(([domainName, group]) => (
                <View key={domainName} style={s.domainGroup}>
                  <Text style={s.label}>{domainName}</Text>
                  {group.active.map((project) => {
                    const pct =
                      progressByProject[project.id] !== undefined
                        ? Math.max(0, Math.min(100, Math.round(progressByProject[project.id])))
                        : null;
                    return (
                      <Pressable
                        key={project.id}
                        accessibilityRole="button"
                        onPress={() => open(project)}
                        style={s.card}
                      >
                        <View style={s.cardHeaderRow}>
                          <Text style={s.cardTitle}>{project.title}</Text>
                          <Text style={[s.statusBadge, s.statusBadgeActive]}>
                            {project.status}
                          </Text>
                        </View>
                        {pct !== null ? (
                          <>
                            <Text style={s.helper}>
                              {project.status} • {pct} %
                            </Text>
                            <View style={s.progressTrack}>
                              <View style={[s.progressFill, { width: `${pct}%` }]} />
                            </View>
                          </>
                        ) : (
                          <Text style={s.helper}>{project.status}</Text>
                        )}
                      </Pressable>
                    );
                  })}
                  {group.completed.map((project) => {
                    const pct =
                      progressByProject[project.id] !== undefined
                        ? Math.max(0, Math.min(100, Math.round(progressByProject[project.id])))
                        : null;
                    return (
                      <Pressable
                        key={project.id}
                        accessibilityRole="button"
                        onPress={() => open(project)}
                        style={s.card}
                      >
                        <View style={s.cardHeaderRow}>
                          <Text style={s.cardTitle}>{project.title}</Text>
                          <Text style={[s.statusBadge, s.statusBadgeDone]}>
                            {project.status}
                          </Text>
                        </View>
                        {pct !== null ? (
                          <>
                            <Text style={s.helper}>
                              {project.status} • {pct} %
                            </Text>
                            <View style={s.progressTrack}>
                              <View style={[s.progressFill, { width: `${pct}%` }]} />
                            </View>
                          </>
                        ) : (
                          <Text style={s.helper}>{project.status}</Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              {!projects.length ? <Text>Aucun projet pour le moment.</Text> : null}
            </ScrollView>
          )}
        </>
      ) : selected && !editing ? (
        <ScrollView accessibilityLabel="Fiche du projet">
          <Text style={s.heading}>{selected.title}</Text>
          <Text>Statut : {selected.status}</Text>
          <Text>Description : {selected.description || 'Aucune description'}</Text>
          <Text>Type : {selected.type}</Text>
          <Text>
            Domaine : {selected.life_domain.name}
            {selected.life_domain.is_active ? '' : ' — Désactivé'}
          </Text>
          <Text>Importance : {selected.importance || 'Non renseignée'}</Text>
          {selected.deadline ? (
            <Text>Échéance : {selected.deadline}</Text>
          ) : (
            <Text>Échéance : aucune</Text>
          )}
          {selected.status === 'Actif' ? (
            <ProjectRoadmap
              client={client}
              onProjectUpdated={async () => {
                await refresh();
                setSelected(undefined);
              }}
              onSwitchProject={() => setSelected(undefined)}
              project={selected}
              projectId={selected.id}
              projectTitle={selected.title}
              projectDescription={selected.description}
            />
          ) : (
            <ProjectHistoryPanel client={client} projectId={selected.id} />
          )}
          {selected.type === 'Continu' && selected.status === 'Actif' ? (
            <ProjectCyclesPanel client={client} projectId={selected.id} />
          ) : null}
          {error ? (
            <Text accessibilityLiveRegion="polite" style={s.error}>
              {error}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => setEditing(true)}
            style={s.button}
          >
            <Text style={s.buttonText}>Modifier</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelected(undefined)}
            style={s.secondaryButton}
          >
            <Text style={s.secondaryButtonText}>Retour à la liste</Text>
          </Pressable>
        </ScrollView>
      ) : selected ? (
        <ScrollView>
          <Text style={s.heading}>Modifier le projet</Text>
          {renderProjectFields()}
        </ScrollView>
      ) : proposal ? (
        <ScrollView>
          <Text style={s.heading}>Vérifiez la proposition</Text>
          <Text style={s.message}>{assistantMessage}</Text>
          {renderProjectFields()}
        </ScrollView>
      ) : intakeStarted ? (
        <ScrollView>
          <Text style={s.message}>{assistantMessage}</Text>
          <TextInput
            accessibilityLabel="Votre réponse"
            multiline
            onChangeText={setIntakeAnswer}
            placeholder="Votre réponse"
            style={[s.input, s.multiline]}
            value={intakeAnswer}
          />
          <VoiceAssistantBar
            assistantText={assistantMessage}
            onDictatedText={(text) => setIntakeAnswer(text)}
          />
          {error ? (
            <Text accessibilityLiveRegion="polite" style={s.error}>
              {error}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={saving || !intakeAnswer.trim()}
            onPress={() => void continueIntake(intakeAnswer)}
            style={s.button}
          >
            <Text style={s.buttonText}>
              {saving ? 'Réponse en cours…' : 'Répondre'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelected(undefined)}
            style={s.secondaryButton}
          >
            <Text style={s.secondaryButtonText}>Annuler le guidage</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <ScrollView>
          <Text style={s.heading}>Décrivons votre projet</Text>
          <Text style={s.message}>
            Décrivez librement votre projet. L’assistant posera une question à la fois, puis vous pourrez vérifier les informations avant toute création.
          </Text>
          <TextInput
            accessibilityLabel="Description initiale du projet"
            multiline
            onChangeText={setDescription}
            placeholder="Qu’aimeriez-vous accomplir ?"
            style={[s.input, s.multiline]}
            value={description}
          />
          <VoiceAssistantBar
            onDictatedText={(text) => setDescription(text)}
          />
          {error ? (
            <Text accessibilityLiveRegion="polite" style={s.error}>
              {error}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={saving || !description.trim()}
            onPress={() => void continueIntake(description)}
            style={s.button}
          >
            <Text style={s.buttonText}>
              {saving ? 'Préparation du guidage…' : 'Commencer le guidage'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelected(undefined)}
            style={s.secondaryButton}
          >
            <Text style={s.secondaryButtonText}>Annuler</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 680,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 32,
    backgroundColor: '#F4F6F1',
  },
  heading: {
    fontSize: 26,
    fontWeight: '800',
    color: '#16231D',
    letterSpacing: -0.3,
    marginTop: 8,
    marginBottom: 6,
  },
  message: { marginTop: 10, marginBottom: 8, color: '#3F554A', lineHeight: 22, fontSize: 15 },
  label: { marginTop: 14, fontWeight: '700', color: '#1B4D3E', fontSize: 14 },
  helper: { marginTop: 6, color: '#63756B', fontSize: 13, lineHeight: 19 },
  domainGroup: { marginTop: 12, gap: 8 },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F6FAF7',
    borderWidth: 1,
    borderColor: '#CED9D1',
  },
  button: {
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginVertical: 8,
    backgroundColor: '#1B4D3E',
    borderRadius: 12,
  },
  buttonText: { color: '#FFFFFF', textAlign: 'center', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  secondaryButtonText: { color: '#1B4D3E', textAlign: 'center', fontWeight: '600', fontSize: 14 },
  card: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    marginTop: 8,
    shadowColor: '#132A1E',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: '#16231D' },
  statusBadge: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusBadgeActive: { backgroundColor: '#1B4D3E', color: '#FFFFFF' },
  statusBadgeDone: { backgroundColor: '#E5F0EA', color: '#1B4D3E' },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 999,
    backgroundColor: '#E3EBE5',
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#1B4D3E',
  },
  choiceCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    marginTop: 8,
  },
  choiceCardSelected: {
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  choice: { fontSize: 14, fontWeight: '600', color: '#1B4D3E' },
  choiceSelected: { fontWeight: '800', color: '#1B4D3E' },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 10,
    fontSize: 15,
    color: '#16231D',
  },
  multiline: { minHeight: 112, paddingVertical: 12, textAlignVertical: 'top' },
  error: { marginTop: 12, color: '#9B2C2C', fontSize: 14 },
});
