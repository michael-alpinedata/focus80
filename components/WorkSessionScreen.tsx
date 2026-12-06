import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  completeProjectActionAt80,
  updateActiveProjectAction,
  type ProjectAction,
} from '../lib/project-actions';
import { captureQuickIdea, type ProjectIdeasClient } from '../lib/project-ideas';
import {
  loadSavedWorkSession,
  requestSessionUnblock,
  requestTimerEndReview,
  resolveSessionDurationMinutes,
  saveWorkSessionProgress,
  startWorkSession,
  validateSessionDuration,
  type SessionSubstep,
  type SessionUnblockMessage,
  type SessionUnblockResult,
  type TimerEndReviewResult,
  type WorkSession,
  type WorkSessionsClient,
} from '../lib/work-sessions';

interface Props {
  client: WorkSessionsClient &
    ProjectIdeasClient &
    Pick<Partial<SupabaseClient>, 'from' | 'rpc' | 'functions'>;
  projectId: string;
  stepId?: string;
  projectTitle?: string;
  action: ProjectAction;
  onActionCompleted: (completedAction: ProjectAction) => void | Promise<void>;
  onActionUpdated?: (updatedAction: ProjectAction) => void | Promise<void>;
  onExit: () => void | Promise<void>;
  onSwitchProject?: () => void | Promise<void>;
}

function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export default function WorkSessionScreen({
  client,
  projectId,
  stepId,
  projectTitle = '',
  action,
  onActionCompleted,
  onActionUpdated,
  onExit,
  onSwitchProject,
}: Props) {
  const defaultMinutes = resolveSessionDurationMinutes(
    action.estimated_duration_minutes,
  );
  const [session, setSession] = useState<WorkSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [durationInput, setDurationInput] = useState(String(defaultMinutes));
  const [continueDurationInput, setContinueDurationInput] = useState(
    String(defaultMinutes),
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(defaultMinutes * 60);
  const [timerEnded, setTimerEnded] = useState(false);

  const [substeps, setSubsteps] = useState<SessionSubstep[]>([]);
  const [newSubstepTitle, setNewSubstepTitle] = useState('');
  const [editingSubstepId, setEditingSubstepId] = useState<string | null>(null);
  const [editingSubstepTitle, setEditingSubstepTitle] = useState('');

  const [ideaCaptureOpen, setIdeaCaptureOpen] = useState(false);
  const [ideaInput, setIdeaInput] = useState('');
  const [ideaMessage, setIdeaMessage] = useState('');
  const [ideaError, setIdeaError] = useState('');
  const [ideaSaving, setIdeaSaving] = useState(false);

  const [unblockOpen, setUnblockOpen] = useState(false);
  const [unblockInput, setUnblockInput] = useState('');
  const [unblockHistory, setUnblockHistory] = useState<SessionUnblockMessage[]>(
    [],
  );
  const [unblockResult, setUnblockResult] =
    useState<SessionUnblockResult | null>(null);
  const [unblockLoading, setUnblockLoading] = useState(false);
  const [unblockError, setUnblockError] = useState('');

  const [timerNote, setTimerNote] = useState('');
  const [timerReview, setTimerReview] = useState<TimerEndReviewResult | null>(
    null,
  );
  const [timerReviewLoading, setTimerReviewLoading] = useState(false);
  const [timerReviewError, setTimerReviewError] = useState('');

  const [completing, setCompleting] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [error, setError] = useState('');

  const completingRef = useRef(false);
  const substepCounterRef = useRef(0);

  useEffect(() => {
    let active = true;
    const initialMinutes = resolveSessionDurationMinutes(
      action.estimated_duration_minutes,
    );
    setLoadingSession(true);
    setError('');
    setTimerReview(null);
    setTimerReviewError('');
    setTimerNote('');
    setIdeaMessage('');
    setIdeaError('');

    void (async () => {
      try {
        const saved = await loadSavedWorkSession(client, projectId, action.id);
        if (!active) return;
        if (saved) {
          setSession(saved);
          setSubsteps(saved.substeps);
          setDurationInput(String(saved.planned_duration_minutes));
          setContinueDurationInput(String(saved.planned_duration_minutes));
          setElapsedSeconds(saved.elapsed_seconds);
          setRemainingSeconds(saved.remaining_seconds);
          setTimerEnded(
            saved.remaining_seconds === 0 && saved.status === 'active',
          );
        } else {
          setSession(null);
          setSubsteps([]);
          setDurationInput(String(initialMinutes));
          setContinueDurationInput(String(initialMinutes));
          setElapsedSeconds(0);
          setRemainingSeconds(initialMinutes * 60);
          setTimerEnded(false);
        }
      } catch (loadError) {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Impossible de charger la session de travail.',
        );
      } finally {
        if (active) setLoadingSession(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [client, projectId, action.id, action.estimated_duration_minutes]);

  useEffect(() => {
    if (!session || session.status !== 'active' || timerEnded) return undefined;
    const intervalId = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setTimerEnded(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(intervalId);
  }, [session?.id, session?.status, timerEnded]);

  const currentSnapshot = (baseSession: WorkSession): WorkSession => ({
    ...baseSession,
    elapsed_seconds: elapsedSeconds,
    remaining_seconds: remainingSeconds,
    substeps,
  });

  const handleStartSession = async () => {
    const check = validateSessionDuration(durationInput);
    if (!check.valid) {
      setError(check.error);
      return;
    }
    setSavingSession(true);
    setError('');
    try {
      const started = await startWorkSession(client, {
        projectId,
        actionId: action.id,
        durationMinutes: check.minutes,
        substeps,
      });
      setSession(started);
      setContinueDurationInput(String(started.planned_duration_minutes));
      setElapsedSeconds(started.elapsed_seconds);
      setRemainingSeconds(started.remaining_seconds);
      setTimerEnded(false);
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : 'Impossible de démarrer la session.',
      );
    } finally {
      setSavingSession(false);
    }
  };

  const persistCurrentSession = async (
    mode: 'pause' | 'resume' | 'resume_later' | 'finish' | 'project_switch',
    nextSubsteps: SessionSubstep[] = substeps,
    overrideSeconds?: { elapsed: number; remaining: number; plannedMinutes?: number },
  ): Promise<WorkSession | null> => {
    if (!session) return null;
    const snapshot: WorkSession = {
      ...session,
      planned_duration_minutes:
        overrideSeconds?.plannedMinutes ?? session.planned_duration_minutes,
      elapsed_seconds: overrideSeconds?.elapsed ?? elapsedSeconds,
      remaining_seconds: overrideSeconds?.remaining ?? remainingSeconds,
      substeps: nextSubsteps,
    };
    const updated = await saveWorkSessionProgress(client, snapshot, mode);
    setSession(updated);
    return updated;
  };

  const handlePause = async () => {
    if (!session || savingSession) return;
    setSavingSession(true);
    setError('');
    try {
      await persistCurrentSession('pause');
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de mettre la session en pause.',
      );
    } finally {
      setSavingSession(false);
    }
  };

  const handleResume = async () => {
    if (!session || savingSession) return;
    setSavingSession(true);
    setError('');
    try {
      await persistCurrentSession('resume');
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de reprendre la session.',
      );
    } finally {
      setSavingSession(false);
    }
  };

  const handleResumeLater = async () => {
    if (!session || savingSession) return;
    setSavingSession(true);
    setError('');
    try {
      await persistCurrentSession('resume_later');
      await onExit();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de sauvegarder la session.',
      );
    } finally {
      setSavingSession(false);
    }
  };

  const handleFinishSession = async () => {
    if (savingSession) return;
    setSavingSession(true);
    setError('');
    try {
      if (session) {
        await persistCurrentSession('finish');
      }
      await onExit();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de terminer la session.',
      );
    } finally {
      setSavingSession(false);
    }
  };

  const handleSwitchProject = async () => {
    if (!onSwitchProject || savingSession) return;
    setSavingSession(true);
    setError('');
    try {
      if (session && session.status !== 'completed') {
        await persistCurrentSession('project_switch');
      }
      await onSwitchProject();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de sauvegarder avant de changer de projet.',
      );
    } finally {
      setSavingSession(false);
    }
  };

  const handleCompleteAt80 = async () => {
    if (completingRef.current) return;
    completingRef.current = true;
    setCompleting(true);
    setError('');
    try {
      const completedAction = await completeProjectActionAt80(
        client as Pick<SupabaseClient, 'from'>,
        projectId,
        action.id,
      );
      if (session && session.status !== 'completed') {
        try {
          await saveWorkSessionProgress(
            client,
            currentSnapshot(session),
            'finish',
          );
        } catch {
          // Best effort close of session after action validation.
        }
      }
      await onActionCompleted(completedAction);
    } catch (completeError) {
      setError(
        completeError instanceof Error
          ? completeError.message
          : 'Impossible de valider cette action à 80 %.',
      );
    } finally {
      completingRef.current = false;
      setCompleting(false);
    }
  };

  const syncSubstepsIfStarted = async (nextSubsteps: SessionSubstep[]) => {
    if (!session || session.status === 'completed') return;
    try {
      const updated = await saveWorkSessionProgress(
        client,
        {
          ...currentSnapshot(session),
          substeps: nextSubsteps,
        },
        session.status === 'paused' ? 'pause' : 'sync',
      );
      setSession(updated);
    } catch {
      // Keep local substeps intact even if background sync fails.
    }
  };

  const handleAddSubstep = async () => {
    const trimmed = newSubstepTitle.trim();
    if (!trimmed) {
      setError('Saisissez une sous-étape avant de l’ajouter.');
      return;
    }
    substepCounterRef.current += 1;
    const next = [
      ...substeps,
      {
        id: `substep-${substepCounterRef.current}`,
        title: trimmed,
        completed: false,
      },
    ];
    setSubsteps(next);
    setNewSubstepTitle('');
    setError('');
    await syncSubstepsIfStarted(next);
  };

  const handleToggleSubstep = async (substepId: string) => {
    const next = substeps.map((item) =>
      item.id === substepId ? { ...item, completed: !item.completed } : item,
    );
    setSubsteps(next);
    await syncSubstepsIfStarted(next);
  };

  const handleSaveEditedSubstep = async () => {
    if (!editingSubstepId) return;
    const trimmed = editingSubstepTitle.trim();
    if (!trimmed) {
      setError('Le titre de la sous-étape ne peut pas être vide.');
      return;
    }
    const next = substeps.map((item) =>
      item.id === editingSubstepId ? { ...item, title: trimmed } : item,
    );
    setSubsteps(next);
    setEditingSubstepId(null);
    setEditingSubstepTitle('');
    setError('');
    await syncSubstepsIfStarted(next);
  };

  const handleDeleteSubstep = async (substepId: string) => {
    const next = substeps.filter((item) => item.id !== substepId);
    setSubsteps(next);
    if (editingSubstepId === substepId) {
      setEditingSubstepId(null);
      setEditingSubstepTitle('');
    }
    await syncSubstepsIfStarted(next);
  };

  const handleCaptureIdea = async () => {
    if (ideaSaving) return;
    setIdeaSaving(true);
    setIdeaError('');
    setIdeaMessage('');
    try {
      await captureQuickIdea(client, projectId, ideaInput);
      setIdeaInput('');
      setIdeaMessage('Idée enregistrée dans « En attente ».');
    } catch (captureError) {
      setIdeaError(
        captureError instanceof Error
          ? captureError.message
          : 'Impossible d’enregistrer cette idée.',
      );
    } finally {
      setIdeaSaving(false);
    }
  };

  const sendUnblockMessage = async (messageText: string) => {
    const trimmed = messageText.trim();
    if (!trimmed || unblockLoading) {
      if (!trimmed) setUnblockError('Expliquez brièvement ce qui vous bloque.');
      return;
    }
    setUnblockLoading(true);
    setUnblockError('');
    try {
      const result = await requestSessionUnblock(client, {
        projectId,
        stepId: stepId ?? action.step_id,
        message: trimmed,
        history: unblockHistory,
        substeps,
      });
      setUnblockHistory((prev) => [
        ...prev,
        { role: 'user', content: trimmed.slice(0, 1_200) },
        { role: 'assistant', content: result.assistant_message.slice(0, 1_200) },
      ]);
      setUnblockResult(result);
      setUnblockInput('');
    } catch (helpError) {
      setUnblockError(
        helpError instanceof Error
          ? helpError.message
          : 'L’aide IA est momentanément indisponible.',
      );
    } finally {
      setUnblockLoading(false);
    }
  };

  const handleAddProposedSubsteps = async () => {
    if (!unblockResult?.proposed_substeps?.length) return;
    const additions = unblockResult.proposed_substeps.map((title) => {
      substepCounterRef.current += 1;
      return {
        id: `substep-${substepCounterRef.current}`,
        title,
        completed: false,
      };
    });
    const next = [...substeps, ...additions];
    setSubsteps(next);
    setUnblockResult((prev) =>
      prev ? { ...prev, proposed_substeps: undefined } : prev,
    );
    await syncSubstepsIfStarted(next);
  };

  const handleApplyActionAdaptation = async () => {
    const adaptation = unblockResult?.proposed_action_adaptation;
    if (!adaptation) return;
    setUnblockLoading(true);
    setUnblockError('');
    try {
      const updatedAction = await updateActiveProjectAction(
        client as Pick<SupabaseClient, 'from'>,
        projectId,
        action.id,
        adaptation,
      );
      setUnblockResult((prev) =>
        prev ? { ...prev, proposed_action_adaptation: null } : prev,
      );
      await onActionUpdated?.(updatedAction);
    } catch (adaptError) {
      setUnblockError(
        adaptError instanceof Error
          ? adaptError.message
          : 'Impossible d’appliquer cette adaptation.',
      );
    } finally {
      setUnblockLoading(false);
    }
  };

  const handleRequestTimerReview = async () => {
    if (timerReviewLoading) return;
    setTimerReviewLoading(true);
    setTimerReviewError('');
    try {
      const result = await requestTimerEndReview(client, {
        projectId,
        actionId: action.id,
        substeps,
        note: timerNote.trim() || undefined,
      });
      setTimerReview(result);
    } catch (reviewError) {
      setTimerReviewError(
        reviewError instanceof Error
          ? reviewError.message
          : 'L’analyse IA est momentanément indisponible. Choisissez librement ci-dessous.',
      );
    } finally {
      setTimerReviewLoading(false);
    }
  };

  const handleContinueAfterTimer = async () => {
    if (!session || savingSession) return;
    const check = validateSessionDuration(continueDurationInput);
    if (!check.valid) {
      setError(check.error);
      return;
    }
    setSavingSession(true);
    setError('');
    try {
      const nextRemaining = check.minutes * 60;
      const updated = await persistCurrentSession('resume', substeps, {
        elapsed: elapsedSeconds,
        remaining: nextRemaining,
        plannedMinutes: check.minutes,
      });
      if (updated) {
        setRemainingSeconds(nextRemaining);
        setTimerEnded(false);
        setTimerReview(null);
        setTimerReviewError('');
      }
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Impossible de prolonger la session.',
      );
    } finally {
      setSavingSession(false);
    }
  };

  const checkedSubsteps = substeps.filter((item) => item.completed);
  const remainingSubsteps = substeps.filter((item) => !item.completed);

  return (
    <ScrollView accessibilityLabel="Espace de travail de session" style={s.box}>
      <Text style={s.heading}>Session de travail</Text>
      {projectTitle ? <Text style={s.muted}>Projet : {projectTitle}</Text> : null}

      <View style={s.card}>
        <Text style={s.title}>{action.title}</Text>
        {action.description ? <Text>{action.description}</Text> : null}
        <Text style={s.dod}>
          Critères de fin à 80 % (DoD) : {action.completion_criteria}
        </Text>
      </View>

      {loadingSession ? <Text>Chargement de la session…</Text> : null}

      {!session ? (
        <View style={s.card}>
          <Text style={s.subheading}>Minuteur de session</Text>
          <TextInput
            accessibilityLabel="Durée du minuteur (minutes)"
            keyboardType="numeric"
            onChangeText={setDurationInput}
            placeholder="Durée en minutes (ex. 15)"
            style={s.input}
            value={durationInput}
          />
          <Pressable
            accessibilityRole="button"
            disabled={savingSession}
            onPress={() => void handleStartSession()}
            style={s.primaryButton}
          >
            <Text style={s.primaryButtonText}>
              {savingSession ? 'Démarrage…' : 'Démarrer la session'}
            </Text>
          </Pressable>
        </View>
      ) : !timerEnded ? (
        <View style={s.card}>
          <Text style={s.subheading}>Minuteur</Text>
          <Text style={s.timer}>
            Temps restant : {formatSeconds(remainingSeconds)}
          </Text>
          <Text>Temps écoulé : {formatSeconds(elapsedSeconds)}</Text>
          {session.status === 'paused' ? (
            <>
              <Text style={s.muted}>Session en pause</Text>
              <Pressable
                accessibilityRole="button"
                disabled={savingSession}
                onPress={() => void handleResume()}
                style={s.primaryButton}
              >
                <Text style={s.primaryButtonText}>Reprendre</Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              accessibilityRole="button"
              disabled={savingSession}
              onPress={() => void handlePause()}
              style={s.secondaryButton}
            >
              <Text>Pause</Text>
            </Pressable>
          )}
          <View style={s.row}>
            <Pressable
              accessibilityRole="button"
              disabled={savingSession}
              onPress={() => void handleResumeLater()}
              style={s.secondaryButton}
            >
              <Text>Reprendre plus tard</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={savingSession}
              onPress={() => void handleFinishSession()}
              style={s.secondaryButton}
            >
              <Text>Terminer la session</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={s.card}>
          <Text style={s.subheading}>Fin du minuteur</Text>
          <Text>
            Sous-étapes cochées ({checkedSubsteps.length}) :{' '}
            {checkedSubsteps.length
              ? checkedSubsteps.map((item) => item.title).join(', ')
              : 'aucune'}
          </Text>
          <Text>
            Sous-étapes restantes ({remainingSubsteps.length}) :{' '}
            {remainingSubsteps.length
              ? remainingSubsteps.map((item) => item.title).join(', ')
              : 'aucune'}
          </Text>
          <TextInput
            accessibilityLabel="Bilan rapide de fin de minuteur (facultatif)"
            maxLength={1_200}
            multiline
            onChangeText={setTimerNote}
            placeholder="Comment ça s’est passé ? (facultatif)"
            style={[s.input, s.multiline]}
            value={timerNote}
          />
          <Pressable
            accessibilityRole="button"
            disabled={timerReviewLoading}
            onPress={() => void handleRequestTimerReview()}
            style={s.secondaryButton}
          >
            <Text>
              {timerReviewLoading
                ? 'Analyse en cours…'
                : 'Obtenir une recommandation IA'}
            </Text>
          </Pressable>
          {timerReview ? (
            <View style={s.notice}>
              <Text style={s.title}>
                Recommandation : {timerReview.recommendation}
              </Text>
              <Text>{timerReview.assistant_message}</Text>
            </View>
          ) : null}
          {timerReviewError ? (
            <Text accessibilityLiveRegion="polite" style={s.muted}>
              {timerReviewError}
            </Text>
          ) : null}
          <TextInput
            accessibilityLabel="Nouvelle durée pour continuer (minutes)"
            keyboardType="numeric"
            onChangeText={setContinueDurationInput}
            placeholder="Durée pour continuer (min)"
            style={s.input}
            value={continueDurationInput}
          />
          <View style={s.row}>
            <Pressable
              accessibilityRole="button"
              disabled={completing}
              onPress={() => void handleCompleteAt80()}
              style={s.primaryButton}
            >
              <Text style={s.primaryButtonText}>Terminer à 80 %</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={savingSession}
              onPress={() => void handleContinueAfterTimer()}
              style={s.secondaryButton}
            >
              <Text>Continuer</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={savingSession}
              onPress={() => void handleResumeLater()}
              style={s.secondaryButton}
            >
              <Text>Reporter</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={s.card}>
        <Text style={s.subheading}>
          Sous-étapes temporaires (session uniquement)
        </Text>
        {substeps.map((substep) => (
          <View key={substep.id} style={s.substepRow}>
            {editingSubstepId === substep.id ? (
              <View>
                <TextInput
                  accessibilityLabel={`Modifier ${substep.title}`}
                  onChangeText={setEditingSubstepTitle}
                  style={s.input}
                  value={editingSubstepTitle}
                />
                <View style={s.row}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleSaveEditedSubstep()}
                    style={s.secondaryButton}
                  >
                    <Text>Enregistrer la sous-étape</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setEditingSubstepId(null);
                      setEditingSubstepTitle('');
                    }}
                    style={s.secondaryButton}
                  >
                    <Text>Annuler la modification</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <Pressable
                  accessibilityLabel={`Basculer ${substep.title}`}
                  accessibilityRole="button"
                  onPress={() => void handleToggleSubstep(substep.id)}
                  style={[s.choiceCard, substep.completed && s.choiceCardSelected]}
                >
                  <Text style={s.choiceText}>
                    {substep.completed ? '✓ ' : '☐ '}
                    {substep.title}
                  </Text>
                </Pressable>
                <View style={s.row}>
                  <Pressable
                    accessibilityLabel={`Éditer ${substep.title}`}
                    accessibilityRole="button"
                    onPress={() => {
                      setEditingSubstepId(substep.id);
                      setEditingSubstepTitle(substep.title);
                    }}
                    style={s.pillButton}
                  >
                    <Text style={s.pillButtonText}>Modifier</Text>
                  </Pressable>
                  <Pressable
                    accessibilityLabel={`Supprimer ${substep.title}`}
                    accessibilityRole="button"
                    onPress={() => void handleDeleteSubstep(substep.id)}
                    style={s.pillButton}
                  >
                    <Text style={s.pillButtonText}>Supprimer</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        ))}
        <TextInput
          accessibilityLabel="Nouvelle sous-étape"
          onChangeText={setNewSubstepTitle}
          placeholder="Ajouter une sous-étape temporaire"
          style={s.input}
          value={newSubstepTitle}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleAddSubstep()}
          style={s.secondaryButton}
        >
          <Text>Ajouter la sous-étape</Text>
        </Pressable>
      </View>

      <View style={s.card}>
        <Pressable
          accessibilityRole="button"
          disabled={completing}
          onPress={() => void handleCompleteAt80()}
          style={s.primaryButton}
        >
          <Text style={s.primaryButtonText}>
            {completing
              ? 'Validation…'
              : 'Fait à 80 % — C’est suffisant !'}
          </Text>
        </Pressable>

        <View style={s.row}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setIdeaCaptureOpen((prev) => !prev)}
            style={s.secondaryButton}
          >
            <Text>Capturer une idée</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setUnblockOpen((prev) => !prev)}
            style={s.secondaryButton}
          >
            <Text>Besoin d’aide</Text>
          </Pressable>
        </View>

        {ideaCaptureOpen ? (
          <View style={s.notice}>
            <Text style={s.title}>Capture rapide d’idée</Text>
            <TextInput
              accessibilityLabel="Idée à capturer rapidement"
              onChangeText={setIdeaInput}
              placeholder="Notez votre idée sans quitter la session"
              style={s.input}
              value={ideaInput}
            />
            {ideaError ? (
              <Text accessibilityLiveRegion="polite" style={s.error}>
                {ideaError}
              </Text>
            ) : null}
            {ideaMessage ? (
              <Text accessibilityLiveRegion="polite">{ideaMessage}</Text>
            ) : null}
            <View style={s.row}>
              <Pressable
                accessibilityRole="button"
                disabled={ideaSaving}
                onPress={() => void handleCaptureIdea()}
                style={s.secondaryButton}
              >
                <Text>
                  {ideaSaving ? 'Enregistrement…' : 'Enregistrer l’idée'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIdeaCaptureOpen(false)}
                style={s.secondaryButton}
              >
                <Text>Fermer la capture</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {unblockOpen ? (
          <View style={s.notice}>
            <Text style={s.title}>Aide pour débloquer la session</Text>
            {unblockResult ? (
              <View>
                <Text>{unblockResult.assistant_message}</Text>
                {unblockResult.quick_choices?.map((choice, index) => (
                  <Pressable
                    accessibilityRole="button"
                    disabled={unblockLoading}
                    key={`choice-${index}`}
                    onPress={() => void sendUnblockMessage(choice)}
                    style={s.secondaryButton}
                  >
                    <Text>{choice}</Text>
                  </Pressable>
                ))}
                {unblockResult.proposed_substeps?.length ? (
                  <View style={s.notice}>
                    <Text style={s.title}>Sous-étapes temporaires proposées</Text>
                    {unblockResult.proposed_substeps.map((stepText, idx) => (
                      <Text key={`prop-sub-${idx}`}>• {stepText}</Text>
                    ))}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void handleAddProposedSubsteps()}
                      style={s.secondaryButton}
                    >
                      <Text>Ajouter ces sous-étapes temporaires</Text>
                    </Pressable>
                  </View>
                ) : null}
                {unblockResult.proposed_action_adaptation ? (
                  <View style={s.notice}>
                    <Text style={s.title}>
                      Adaptation proposée :{' '}
                      {unblockResult.proposed_action_adaptation.title}
                    </Text>
                    {unblockResult.proposed_action_adaptation.description ? (
                      <Text>
                        {unblockResult.proposed_action_adaptation.description}
                      </Text>
                    ) : null}
                    <Text>
                      DoD :{' '}
                      {
                        unblockResult.proposed_action_adaptation
                          .completion_criteria
                      }
                    </Text>
                    <View style={s.row}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={unblockLoading}
                        onPress={() => void handleApplyActionAdaptation()}
                        style={s.primaryButton}
                      >
                        <Text style={s.primaryButtonText}>
                          Appliquer cette adaptation à l’action
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          setUnblockResult((prev) =>
                            prev
                              ? { ...prev, proposed_action_adaptation: null }
                              : prev,
                          )
                        }
                        style={s.secondaryButton}
                      >
                        <Text>Ignorer l’adaptation</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
            <TextInput
              accessibilityLabel="Votre réponse ou blocage"
              maxLength={4_000}
              multiline
              onChangeText={setUnblockInput}
              placeholder="Qu’est-ce qui vous bloque ?"
              style={[s.input, s.multiline]}
              value={unblockInput}
            />
            {unblockError ? (
              <Text accessibilityLiveRegion="polite" style={s.error}>
                {unblockError}
              </Text>
            ) : null}
            <View style={s.row}>
              <Pressable
                accessibilityRole="button"
                disabled={unblockLoading}
                onPress={() => void sendUnblockMessage(unblockInput)}
                style={s.secondaryButton}
              >
                <Text>
                  {unblockLoading ? 'Réflexion…' : 'Envoyer à l’assistant'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setUnblockOpen(false)}
                style={s.secondaryButton}
              >
                <Text>Fermer l’aide</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      {error ? (
        <Text accessibilityLiveRegion="polite" style={s.error}>
          {error}
        </Text>
      ) : null}

      <View style={s.row}>
        {onSwitchProject ? (
          <Pressable
            accessibilityRole="button"
            disabled={savingSession}
            onPress={() => void handleSwitchProject()}
            style={s.secondaryButton}
          >
            <Text>Changer de projet</Text>
          </Pressable>
        ) : null}
        {!session ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void onExit()}
            style={s.secondaryButton}
          >
            <Text>Retour au parcours</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  box: {
    flex: 1,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    backgroundColor: '#F4F6F1',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 32,
  },
  heading: { fontSize: 24, fontWeight: '800', color: '#16231D', marginBottom: 6 },
  subheading: { fontSize: 16, fontWeight: '700', color: '#1B4D3E', marginBottom: 8 },
  title: { fontSize: 17, fontWeight: '700', color: '#16231D', marginBottom: 6 },
  dod: {
    marginTop: 8,
    color: '#2A3A32',
    backgroundColor: '#F3F8F4',
    borderWidth: 1,
    borderColor: '#DCE5DC',
    borderLeftWidth: 3,
    borderLeftColor: '#1B4D3E',
    padding: 10,
    borderRadius: 10,
  },
  timer: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1B4D3E',
    marginVertical: 10,
    fontVariant: ['tabular-nums'],
  },
  muted: { color: '#63756B', marginBottom: 6, fontSize: 14 },
  card: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    marginTop: 12,
    shadowColor: '#132A1E',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  substepRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#EDF2EE',
  },
  choiceCard: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  choiceCardSelected: {
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  choiceText: { fontSize: 14, fontWeight: '600', color: '#1B4D3E' },
  pillButton: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  pillButtonText: { color: '#1B4D3E', fontSize: 13, fontWeight: '600' },
  notice: {
    marginTop: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#F3F8F4',
    borderRadius: 12,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  input: {
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginVertical: 6,
    fontSize: 15,
    color: '#16231D',
  },
  multiline: { minHeight: 84, paddingVertical: 10, textAlignVertical: 'top' },
  primaryButton: {
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#1B4D3E',
    borderRadius: 12,
    marginTop: 8,
  },
  primaryButtonText: { color: '#FFFFFF', textAlign: 'center', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    borderRadius: 12,
    marginTop: 6,
  },
  error: { color: '#9B2C2C', marginTop: 10, fontSize: 14 },
});
