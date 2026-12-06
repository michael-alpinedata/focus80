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
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadEnergyCheckIns, type EnergyCheckIn } from '../lib/energy-check-ins';
import {
  dismissProgressiveTip,
  deferInitialOnboarding,
  isTipVisible,
  loadOnboardingState,
  markInitialOnboardingCompleted,
  shouldShowInitialOnboarding,
  type OnboardingState,
  type ProgressiveTipId,
} from '../lib/onboarding';
import {
  completeProjectActionAt80,
  loadActiveProjectAction,
  type ProjectAction,
} from '../lib/project-actions';
import {
  requestProjectIntake,
  type IntakeMessage,
} from '../lib/project-intake';
import {
  acceptRestDay,
  evaluatePortfolioBalance,
  getTodayCheckIn,
  loadRecommendationFeedback,
  loadTodayRestDay,
  recordRecommendationFeedback,
  requestEnergyAdaptation,
  requestProjectRecommendation,
  type EnergyAdaptationResult,
  type PortfolioBalanceSummary,
  type ProjectRecommendationResult,
  type RestDayRecord,
} from '../lib/project-recommendation';
import { loadProjects, type Project } from '../lib/projects';
import { OnboardingGuide, ProgressiveTipBanner } from './OnboardingGuide';
import VoiceAssistantBar from './VoiceAssistantBar';
import WorkSessionScreen from './WorkSessionScreen';

export type HomeMode = 'action' | 'daily' | 'assistant';

export interface HomeModeSelectionInput {
  activeProjects: Project[];
  activeAction: ProjectAction | null;
  todayCheckIn: EnergyCheckIn | null;
  adaptation: EnergyAdaptationResult | null;
  restDay: RestDayRecord | null;
}

export function selectDefaultHomeMode({
  activeProjects,
  activeAction,
  todayCheckIn,
  adaptation,
  restDay,
}: HomeModeSelectionInput): HomeMode {
  if (activeProjects.length === 0) {
    return 'assistant';
  }
  if (restDay || adaptation?.adaptation?.level === 'repos complet') {
    return 'daily';
  }
  if (todayCheckIn && todayCheckIn.energy <= 2) {
    const discouragedOrStressed =
      todayCheckIn.mental_states.includes('Découragé') ||
      todayCheckIn.mental_states.includes('Dispersé');
    if (discouragedOrStressed && !activeAction) {
      return 'assistant';
    }
    return 'daily';
  }
  if (activeAction) {
    return 'action';
  }
  return 'daily';
}

interface HomeScreenProps {
  client: Pick<SupabaseClient, 'from' | 'rpc' | 'functions'>;
  userId: string;
  forcedMode?: HomeMode;
  onOpenCheckIn: () => void;
  onOpenProjects: (selectedProjectId?: string) => void;
  onOpenDomains: () => void;
  onStartGuidedProject: () => void;
  onStartManualProject: () => void;
}

export default function HomeScreen({
  client,
  userId,
  forcedMode,
  onOpenCheckIn,
  onOpenProjects,
  onOpenDomains,
  onStartGuidedProject,
  onStartManualProject,
}: HomeScreenProps) {
  const [mode, setMode] = useState<HomeMode>(forcedMode ?? 'daily');
  const [modeManuallyChosen, setModeManuallyChosen] = useState(
    Boolean(forcedMode),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [projects, setProjects] = useState<Project[]>([]);
  const [todayCheckIn, setTodayCheckIn] = useState<EnergyCheckIn | null>(null);
  const [recommendation, setRecommendation] =
    useState<ProjectRecommendationResult | null>(null);
  const [adaptation, setAdaptation] =
    useState<EnergyAdaptationResult | null>(null);
  const [restDay, setRestDay] = useState<RestDayRecord | null>(null);
  const [balance, setBalance] = useState<PortfolioBalanceSummary | null>(null);

  const [activeAction, setActiveAction] = useState<ProjectAction | null>(null);
  const [activeActionProject, setActiveActionProject] =
    useState<Project | null>(null);
  const [sessionOpen, setSessionOpen] = useState(false);

  const [refusalReason, setRefusalReason] = useState('');
  const [showAlternativePicker, setShowAlternativePicker] = useState(false);
  const [feedbackSaving, setFeedbackSaving] = useState(false);

  const [onboarding, setOnboarding] = useState<OnboardingState>({
    initial_completed: false,
    initial_deferred: false,
    dismissed_tips: [],
  });

  const [assistantInput, setAssistantInput] = useState('');
  const [assistantHistory, setAssistantHistory] = useState<IntakeMessage[]>([]);
  const [assistantReply, setAssistantReply] = useState('');
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allProjects, checkIns, onboardingState, todayRest, feedback] =
        await Promise.all([
          loadProjects(client),
          loadEnergyCheckIns(client),
          loadOnboardingState(client, userId),
          loadTodayRestDay(client),
          loadRecommendationFeedback(client),
        ]);

      setProjects(allProjects);
      setOnboarding(onboardingState);
      setRestDay(todayRest);

      const activeProjects = allProjects.filter((p) => p.status === 'Actif');
      const currentCheckIn = getTodayCheckIn(checkIns);
      setTodayCheckIn(currentCheckIn);
      setBalance(evaluatePortfolioBalance(allProjects));

      const [nextRecommendation, nextAdaptation] = await Promise.all([
        requestProjectRecommendation(client, {
          projects: allProjects,
          todayCheckIn: currentCheckIn,
          feedback,
        }),
        requestEnergyAdaptation(client, {
          todayCheckIn: currentCheckIn,
          projects: allProjects,
        }),
      ]);

      setRecommendation(nextRecommendation);
      setAdaptation(nextAdaptation);

      let foundAction: ProjectAction | null = null;
      let foundProject: Project | null = null;
      const candidateId = nextRecommendation.recommendation?.project_id;
      if (candidateId) {
        const candidateProject =
          activeProjects.find((p) => p.id === candidateId) ?? null;
        if (candidateProject) {
          foundAction = await loadActiveProjectAction(client, candidateId);
          if (foundAction) foundProject = candidateProject;
        }
      }
      if (!foundAction) {
        for (const project of activeProjects) {
          if (project.id === candidateId) continue;
          const act = await loadActiveProjectAction(client, project.id);
          if (act) {
            foundAction = act;
            foundProject = project;
            break;
          }
        }
      }
      setActiveAction(foundAction);
      setActiveActionProject(foundProject);

      if (forcedMode) {
        setMode(forcedMode);
      } else if (!modeManuallyChosen) {
        setMode(
          selectDefaultHomeMode({
            activeProjects,
            activeAction: foundAction,
            todayCheckIn: currentCheckIn,
            adaptation: nextAdaptation,
            restDay: todayRest,
          }),
        );
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Impossible de charger l’accueil.',
      );
    } finally {
      setLoading(false);
    }
  }, [client, forcedMode, modeManuallyChosen, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (forcedMode) {
      setMode(forcedMode);
    }
  }, [forcedMode]);

  const switchMode = (nextMode: HomeMode) => {
    setModeManuallyChosen(true);
    setMode(nextMode);
  };

  const handleDismissRecommendation = async () => {
    if (!recommendation?.recommendation || feedbackSaving) return;
    setFeedbackSaving(true);
    setError('');
    try {
      await recordRecommendationFeedback(client, {
        recommendedProjectId: recommendation.recommendation.project_id,
        feedbackType: 'dismissed',
        reason: refusalReason,
      });
      setRefusalReason('');
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer ce retour.',
      );
    } finally {
      setFeedbackSaving(false);
    }
  };

  const handleChooseAlternative = async (project: Project) => {
    if (feedbackSaving) return;
    setFeedbackSaving(true);
    setError('');
    try {
      if (
        recommendation?.recommendation &&
        recommendation.recommendation.project_id !== project.id
      ) {
        await recordRecommendationFeedback(client, {
          recommendedProjectId: recommendation.recommendation.project_id,
          chosenProjectId: project.id,
          feedbackType: 'chose_alternative',
          reason: refusalReason,
        });
      }
      setRefusalReason('');
      setShowAlternativePicker(false);
      onOpenProjects(project.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’ouvrir cet autre projet.',
      );
    } finally {
      setFeedbackSaving(false);
    }
  };

  const handleAcceptRestDay = async () => {
    setError('');
    try {
      const saved = await acceptRestDay(client);
      setRestDay(saved);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer cette journée de repos.',
      );
    }
  };

  const handleCompleteActiveAction = async () => {
    if (!activeAction || !activeActionProject || actionBusy) return;
    setActionBusy(true);
    setError('');
    try {
      await completeProjectActionAt80(
        client,
        activeActionProject.id,
        activeAction.id,
      );
      setSessionOpen(false);
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de valider cette action à 80 %.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssistantSend = async () => {
    const trimmed = assistantInput.trim();
    if (!trimmed || assistantBusy) return;
    setAssistantBusy(true);
    setError('');
    try {
      const result = await requestProjectIntake(
        client,
        trimmed,
        assistantHistory,
      );
      setAssistantReply(result.assistant_message);
      setAssistantHistory((prev) => [
        ...prev,
        { role: 'user', content: trimmed },
        { role: 'assistant', content: result.assistant_message },
      ]);
      setAssistantInput('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'L’assistant est temporairement indisponible.',
      );
    } finally {
      setAssistantBusy(false);
    }
  };

  const handleDismissTip = async (tipId: ProgressiveTipId) => {
    const next = await dismissProgressiveTip(client, userId, tipId);
    setOnboarding(next);
  };

  if (sessionOpen && activeAction && activeActionProject) {
    return (
      <WorkSessionScreen
        action={activeAction}
        client={client}
        onActionCompleted={async () => {
          setSessionOpen(false);
          await refresh();
        }}
        onActionUpdated={(updated) => setActiveAction(updated)}
        onExit={() => setSessionOpen(false)}
        onSwitchProject={() => {
          setSessionOpen(false);
          onOpenProjects();
        }}
        projectId={activeActionProject.id}
        projectTitle={activeActionProject.title}
        stepId={activeAction.step_id}
      />
    );
  }

  const activeProjects = projects.filter((p) => p.status === 'Actif');
  const showOnboarding = shouldShowInitialOnboarding(
    onboarding,
    projects.length,
  );

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      style={styles.scroll}
    >
      <Text style={styles.title}>Focus80</Text>

      <View style={styles.modeSwitchRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: mode === 'action' }}
          onPress={() => switchMode('action')}
          style={[styles.modePill, mode === 'action' && styles.modePillActive]}
        >
          <Text
            style={[
              styles.modePillText,
              mode === 'action' && styles.modePillTextActive,
            ]}
          >
            Mode Action
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: mode === 'daily' }}
          onPress={() => switchMode('daily')}
          style={[styles.modePill, mode === 'daily' && styles.modePillActive]}
        >
          <Text
            style={[
              styles.modePillText,
              mode === 'daily' && styles.modePillTextActive,
            ]}
          >
            Vue Quotidienne
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: mode === 'assistant' }}
          onPress={() => switchMode('assistant')}
          style={[
            styles.modePill,
            mode === 'assistant' && styles.modePillActive,
          ]}
        >
          <Text
            style={[
              styles.modePillText,
              mode === 'assistant' && styles.modePillTextActive,
            ]}
          >
            Assistant IA
          </Text>
        </Pressable>
      </View>

      {showOnboarding ? (
        <OnboardingGuide
          onDefer={async () => {
            const next = await deferInitialOnboarding(client, userId);
            setOnboarding(next);
          }}
          onStartGuidedProject={async () => {
            const next = await markInitialOnboardingCompleted(client, userId);
            setOnboarding(next);
            onStartGuidedProject();
          }}
          onStartManualProject={async () => {
            const next = await markInitialOnboardingCompleted(client, userId);
            setOnboarding(next);
            onStartManualProject();
          }}
        />
      ) : null}

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator accessibilityLabel="Chargement de l’accueil" />
          <Text style={styles.muted}>Préparation de votre vue…</Text>
        </View>
      ) : null}

      {!loading && mode === 'action' ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Prochaine action</Text>
          {isTipVisible(onboarding, 'validation_80') ? (
            <ProgressiveTipBanner
              onDismiss={handleDismissTip}
              tipId="validation_80"
            />
          ) : null}
          {activeAction && activeActionProject ? (
            <>
              <Text style={styles.projectLabel}>
                Projet : {activeActionProject.title}
              </Text>
              <Text style={styles.actionTitle}>{activeAction.title}</Text>
              {activeAction.description ? (
                <Text style={styles.body}>{activeAction.description}</Text>
              ) : null}
              <Text style={styles.dod}>
                DoD 80 % : {activeAction.completion_criteria}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSessionOpen(true)}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>
                  Démarrer une session de travail
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={actionBusy}
                onPress={() => void handleCompleteActiveAction()}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>
                  {actionBusy
                    ? 'Validation…'
                    : 'Fait à 80 % — C’est suffisant !'}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.body}>
                Aucune action active prête pour le moment. Ouvrez un projet pour proposer ou créer la prochaine action.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenProjects()}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>Voir mes projets</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : null}

      {!loading && mode === 'daily' ? (
        <View style={styles.sectionStack}>
          {isTipVisible(onboarding, 'check_in') ? (
            <ProgressiveTipBanner
              onDismiss={handleDismissTip}
              tipId="check_in"
            />
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>État du jour</Text>
            {todayCheckIn ? (
              <Text style={styles.body}>
                Énergie {todayCheckIn.energy}/5 — {todayCheckIn.mental_states.join(', ')}
              </Text>
            ) : (
              <Text style={styles.body}>
                Aucun check-in enregistré aujourd’hui. Vous pouvez l’actualiser à tout moment sans obligation.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={onOpenCheckIn}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>
                {todayCheckIn ? 'Mettre à jour mon check-in' : 'Faire mon check-in énergie'}
              </Text>
            </Pressable>
          </View>

          {restDay ? (
            <View style={styles.restCard}>
              <Text style={styles.sectionTitle}>Journée de repos acceptée</Text>
              <Text style={styles.body}>
                Votre journée est considérée comme terminée, sans aucune culpabilisation. Vos actions restent intactes et vous pouvez reprendre spontanément quand vous voulez.
              </Text>
            </View>
          ) : null}

          {adaptation?.adaptation ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Adaptation à votre énergie</Text>
              <Text style={styles.badge}>
                Recommandation : {adaptation.adaptation.level}
              </Text>
              <Text style={styles.body}>
                {adaptation.adaptation.workload_summary} • Nature :{' '}
                {adaptation.adaptation.action_nature}
                {adaptation.adaptation.recommended_duration_minutes !== null
                  ? ` • Durée conseillée : ${adaptation.adaptation.recommended_duration_minutes} min`
                  : ''}
              </Text>
              <Text style={styles.muted}>
                {adaptation.adaptation.justification}
              </Text>
              {adaptation.adaptation.level === 'repos complet' && !restDay ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleAcceptRestDay()}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>
                    Accepter la journée de repos
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {balance?.suggestion ? (
            <View style={styles.gentleCard}>
              <Text style={styles.sectionTitle}>Équilibre des projets</Text>
              <Text style={styles.body}>{balance.suggestion}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={onOpenDomains}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>
                  Voir mes domaines de vie
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Projet recommandé</Text>
            {recommendation?.recommendation ? (
              <>
                <Text style={styles.actionTitle}>
                  {recommendation.recommendation.project_title}
                </Text>
                {recommendation.recommendation.domain_name ? (
                  <Text style={styles.muted}>
                    Domaine : {recommendation.recommendation.domain_name}
                  </Text>
                ) : null}
                <Text style={styles.body}>
                  {recommendation.recommendation.justification}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    onOpenProjects(recommendation.recommendation?.project_id)
                  }
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>
                    Ouvrir ce projet
                  </Text>
                </Pressable>
                <TextInput
                  accessibilityLabel="Motif facultatif si vous passez cette recommandation"
                  onChangeText={setRefusalReason}
                  placeholder="Motif facultatif (ex. : pas le bon moment)"
                  style={styles.input}
                  value={refusalReason}
                />
                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={feedbackSaving}
                    onPress={() => void handleDismissRecommendation()}
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Pas maintenant</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      setShowAlternativePicker((current) => !current)
                    }
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>
                      Choisir un autre projet
                    </Text>
                  </Pressable>
                </View>
                {showAlternativePicker ? (
                  <View style={styles.altList}>
                    {activeProjects.map((project) => (
                      <Pressable
                        key={project.id}
                        accessibilityRole="button"
                        onPress={() => void handleChooseAlternative(project)}
                        style={styles.altItem}
                      >
                        <Text style={styles.altItemText}>{project.title}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <Text style={styles.body}>
                  {recommendation?.assistant_message ??
                    'Aucun projet actif pour le moment.'}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={onStartGuidedProject}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>
                    Démarrer un nouveau projet
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      ) : null}

      {!loading && mode === 'assistant' ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Assistant IA Focus80</Text>
          <Text style={styles.body}>
            Décrivez une idée, un objectif ou un blocage : l’assistant vous guide question par question sans rien imposer.
          </Text>
          {assistantReply ? (
            <View style={styles.replyBox}>
              <Text style={styles.body}>{assistantReply}</Text>
            </View>
          ) : null}
          <TextInput
            accessibilityLabel="Message à l’assistant IA"
            multiline
            onChangeText={setAssistantInput}
            placeholder="Ex. : J’ai envie de lancer un nouveau projet ou je ne sais pas par quoi commencer…"
            style={[styles.input, styles.multiline]}
            value={assistantInput}
          />
          <VoiceAssistantBar
            assistantText={assistantReply}
            onDictatedText={(text) => setAssistantInput(text)}
          />
          <Pressable
            accessibilityRole="button"
            disabled={assistantBusy || !assistantInput.trim()}
            onPress={() => void handleAssistantSend()}
            style={[
              styles.primaryButton,
              (assistantBusy || !assistantInput.trim()) && styles.disabled,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {assistantBusy ? 'Réflexion…' : 'Envoyer à l’assistant'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onStartGuidedProject}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>
              Créer un projet guidé par l’IA
            </Text>
          </Pressable>
        </View>
      ) : null}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#F4F6F1',
  },
  container: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#16231D',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 18,
    marginBottom: 18,
    backgroundColor: '#E8EFE9',
    padding: 4,
    borderRadius: 14,
  },
  modePill: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    backgroundColor: 'transparent',
  },
  modePillActive: {
    backgroundColor: '#1B4D3E',
    shadowColor: '#132A1E',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  modePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3F554A',
    textAlign: 'center',
  },
  modePillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sectionStack: {
    gap: 14,
  },
  card: {
    width: '100%',
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    shadowColor: '#132A1E',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  restCard: {
    width: '100%',
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#BFD7E3',
    backgroundColor: '#EEF5F8',
    shadowColor: '#1E4D63',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  gentleCard: {
    width: '100%',
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EBD9B2',
    backgroundColor: '#FEF9EC',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#16231D',
    letterSpacing: -0.2,
  },
  projectLabel: {
    marginTop: 8,
    fontSize: 13,
    color: '#3A755E',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  actionTitle: {
    marginTop: 6,
    fontSize: 20,
    fontWeight: '800',
    color: '#1B4D3E',
    lineHeight: 26,
  },
  dod: {
    marginTop: 12,
    fontSize: 14,
    color: '#2A3A32',
    backgroundColor: '#F3F8F4',
    borderWidth: 1,
    borderColor: '#DCE5DC',
    borderLeftWidth: 3,
    borderLeftColor: '#1B4D3E',
    padding: 12,
    borderRadius: 10,
    lineHeight: 20,
  },
  badge: {
    marginTop: 8,
    alignSelf: 'flex-start',
    fontSize: 13,
    fontWeight: '700',
    color: '#1B4D3E',
    backgroundColor: '#E5F0EA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  body: {
    marginTop: 10,
    fontSize: 15,
    color: '#32433B',
    lineHeight: 22,
  },
  muted: {
    marginTop: 8,
    fontSize: 13,
    color: '#63756B',
    lineHeight: 19,
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  input: {
    width: '100%',
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    marginTop: 12,
    fontSize: 15,
    color: '#16231D',
  },
  multiline: {
    minHeight: 92,
    paddingVertical: 12,
    textAlignVertical: 'top',
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
    marginTop: 14,
    shadowColor: '#1B4D3E',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 10,
  },
  secondaryButtonText: {
    color: '#1B4D3E',
    fontSize: 14,
    fontWeight: '600',
  },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  altList: {
    marginTop: 12,
    gap: 8,
  },
  altItem: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  altItemText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1B4D3E',
  },
  replyBox: {
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#F2F7F3',
  },
  disabled: {
    opacity: 0.5,
  },
  error: {
    color: '#9B2C2C',
    marginTop: 14,
    textAlign: 'center',
    fontSize: 14,
  },
});
