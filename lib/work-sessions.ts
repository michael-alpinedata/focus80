import type { SupabaseClient } from '@supabase/supabase-js';

export type SessionStatus = 'active' | 'paused' | 'completed';

export interface SessionSubstep {
  id: string;
  title: string;
  completed: boolean;
}

export interface WorkSession {
  id: string;
  project_id: string;
  action_id: string;
  status: SessionStatus;
  planned_duration_minutes: number;
  elapsed_seconds: number;
  remaining_seconds: number;
  substeps: SessionSubstep[];
  started_at: string;
  updated_at: string;
  paused_at: string | null;
  completed_at: string | null;
}

export type TimerEndRecommendation =
  | 'Terminer à 80 %'
  | 'Continuer'
  | 'Reporter';

export interface TimerEndReviewResult {
  assistant_message: string;
  recommendation: TimerEndRecommendation;
}

export type SessionUnblockMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export interface SessionUnblockActionAdaptation {
  title: string;
  description: string;
  completion_criteria: string;
  estimated_duration_minutes?: number;
}

export interface SessionUnblockResult {
  assistant_message: string;
  quick_choices?: string[];
  proposed_substeps?: string[];
  proposed_action_adaptation?: SessionUnblockActionAdaptation | null;
}

export type WorkSessionSaveMode =
  | 'pause'
  | 'resume'
  | 'resume_later'
  | 'finish'
  | 'project_switch'
  | 'sync';

export interface StartWorkSessionInput {
  projectId: string;
  actionId: string;
  durationMinutes: number | string;
  substeps?: SessionSubstep[];
}

export interface TimerEndReviewInput {
  projectId: string;
  actionId: string;
  substeps: SessionSubstep[];
  note?: string;
}

export interface SessionUnblockInput {
  projectId: string;
  stepId: string;
  message: string;
  history?: SessionUnblockMessage[];
  substeps?: SessionSubstep[];
}

export type WorkSessionsClient = Pick<
  Partial<SupabaseClient>,
  'from' | 'functions'
>;

export const DEFAULT_SESSION_DURATION_MINUTES = 15;

const sessionFields =
  'id, project_id, action_id, status, planned_duration_minutes, elapsed_seconds, remaining_seconds, substeps, started_at, updated_at, paused_at, completed_at';

const sessionMemoryStore = new Map<string, WorkSession>();
let localSessionCounter = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isMissingTableError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof Error) {
    return /does not exist|schema cache|could not find the table|unexpected table/i.test(
      error.message,
    );
  }
  if (isRecord(error)) {
    const code = typeof error.code === 'string' ? error.code : '';
    const message = typeof error.message === 'string' ? error.message : '';
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      /does not exist|schema cache|could not find the table|unexpected table/i.test(
        message,
      )
    );
  }
  return false;
}

function isMissingRouteError(error: unknown): boolean {
  if (!error) return false;
  if (isRecord(error)) {
    const status = typeof error.status === 'number' ? error.status : null;
    if (status === 404) return true;
    const context = isRecord(error.context) ? error.context : null;
    if (context && context.status === 404) return true;
    const message = typeof error.message === 'string' ? error.message : '';
    return /404|not found|unknown path|unknown operation|unsupported route/i.test(
      message,
    );
  }
  if (error instanceof Error) {
    return /404|not found|unknown path|unknown operation|unsupported route/i.test(
      error.message,
    );
  }
  return false;
}

function memoryKey(projectId: string, actionId: string): string {
  return `${projectId}:${actionId}`;
}

function cloneSubsteps(substeps: SessionSubstep[]): SessionSubstep[] {
  return substeps.map((substep) => ({
    id: substep.id,
    title: substep.title,
    completed: Boolean(substep.completed),
  }));
}

function cloneSession(session: WorkSession): WorkSession {
  return {
    ...session,
    substeps: cloneSubsteps(session.substeps),
  };
}

function normalizeSubsteps(substeps: SessionSubstep[] = []): SessionSubstep[] {
  return substeps
    .filter(
      (item) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        item.id.trim().length > 0 &&
        typeof item.title === 'string' &&
        item.title.trim().length > 0,
    )
    .map((item) => ({
      id: item.id,
      title: item.title.trim(),
      completed: Boolean(item.completed),
    }));
}

function parseSessionSubstep(value: unknown): SessionSubstep | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    typeof value.completed !== 'boolean'
  ) {
    return null;
  }
  return {
    id: value.id,
    title: value.title,
    completed: value.completed,
  };
}

function parseWorkSession(value: unknown): WorkSession | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.project_id !== 'string' ||
    typeof value.action_id !== 'string' ||
    (value.status !== 'active' &&
      value.status !== 'paused' &&
      value.status !== 'completed') ||
    !Number.isSafeInteger(value.planned_duration_minutes) ||
    (value.planned_duration_minutes as number) < 1 ||
    !Number.isSafeInteger(value.elapsed_seconds) ||
    (value.elapsed_seconds as number) < 0 ||
    !Number.isSafeInteger(value.remaining_seconds) ||
    (value.remaining_seconds as number) < 0 ||
    !Array.isArray(value.substeps) ||
    typeof value.started_at !== 'string' ||
    typeof value.updated_at !== 'string' ||
    (value.paused_at !== null && typeof value.paused_at !== 'string') ||
    (value.completed_at !== null && typeof value.completed_at !== 'string')
  ) {
    return null;
  }
  const substeps: SessionSubstep[] = [];
  for (const item of value.substeps) {
    const parsed = parseSessionSubstep(item);
    if (!parsed) return null;
    substeps.push(parsed);
  }
  return {
    id: value.id,
    project_id: value.project_id,
    action_id: value.action_id,
    status: value.status,
    planned_duration_minutes: value.planned_duration_minutes as number,
    elapsed_seconds: value.elapsed_seconds as number,
    remaining_seconds: value.remaining_seconds as number,
    substeps,
    started_at: value.started_at,
    updated_at: value.updated_at,
    paused_at: value.paused_at,
    completed_at: value.completed_at,
  };
}

function validateHistory(
  history: SessionUnblockMessage[],
): SessionUnblockMessage[] {
  if (!Array.isArray(history) || history.length > 8) {
    throw new Error('La conversation est trop longue. Recommencez.');
  }
  const validated = history.map((item) => {
    if (
      !isRecord(item) ||
      !hasOnlyKeys(item, ['role', 'content']) ||
      (item.role !== 'user' && item.role !== 'assistant') ||
      typeof item.content !== 'string' ||
      !item.content.trim() ||
      item.content.length > 1_200
    ) {
      throw new Error('La conversation est trop longue. Recommencez.');
    }
    return { role: item.role, content: item.content };
  });
  if (
    validated.reduce((total, item) => total + item.content.length, 0) > 5_000
  ) {
    throw new Error('La conversation est trop longue. Recommencez.');
  }
  return validated;
}

function parseTimerEndReviewResult(value: unknown): TimerEndReviewResult | null {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['operation', 'result']) ||
    value.operation !== 'timer_review' ||
    !isRecord(value.result) ||
    !hasOnlyKeys(value.result, ['assistant_message', 'recommendation']) ||
    typeof value.result.assistant_message !== 'string' ||
    !value.result.assistant_message.trim() ||
    (value.result.recommendation !== 'Terminer à 80 %' &&
      value.result.recommendation !== 'Continuer' &&
      value.result.recommendation !== 'Reporter')
  ) {
    return null;
  }
  return {
    assistant_message: value.result.assistant_message,
    recommendation: value.result.recommendation,
  };
}

function parseActionAdaptation(
  value: unknown,
): SessionUnblockActionAdaptation | null {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, [
      'title',
      'description',
      'completion_criteria',
      'estimated_duration_minutes',
    ]) ||
    typeof value.title !== 'string' ||
    !value.title.trim() ||
    typeof value.description !== 'string' ||
    typeof value.completion_criteria !== 'string' ||
    !value.completion_criteria.trim() ||
    (value.estimated_duration_minutes !== undefined &&
      (!Number.isSafeInteger(value.estimated_duration_minutes) ||
        (value.estimated_duration_minutes as number) < 1))
  ) {
    return null;
  }
  return {
    title: value.title.trim(),
    description: value.description,
    completion_criteria: value.completion_criteria.trim(),
    ...(value.estimated_duration_minutes !== undefined
      ? {
          estimated_duration_minutes:
            value.estimated_duration_minutes as number,
        }
      : {}),
  };
}

function parseSessionUnblockResult(value: unknown): SessionUnblockResult | null {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['operation', 'result']) ||
    value.operation !== 'session_unblock' ||
    !isRecord(value.result) ||
    !hasOnlyKeys(value.result, [
      'assistant_message',
      'quick_choices',
      'proposed_substeps',
      'proposed_action_adaptation',
    ]) ||
    typeof value.result.assistant_message !== 'string' ||
    !value.result.assistant_message.trim()
  ) {
    return null;
  }

  let quick_choices: string[] | undefined;
  if (value.result.quick_choices !== undefined) {
    if (
      !Array.isArray(value.result.quick_choices) ||
      value.result.quick_choices.some(
        (choice) => typeof choice !== 'string' || !choice.trim(),
      )
    ) {
      return null;
    }
    quick_choices = value.result.quick_choices.map((c) => c.trim());
  }

  let proposed_substeps: string[] | undefined;
  if (value.result.proposed_substeps !== undefined) {
    if (
      !Array.isArray(value.result.proposed_substeps) ||
      value.result.proposed_substeps.some(
        (step) => typeof step !== 'string' || !step.trim(),
      )
    ) {
      return null;
    }
    proposed_substeps = value.result.proposed_substeps.map((s) => s.trim());
  }

  let proposed_action_adaptation: SessionUnblockActionAdaptation | null | undefined;
  if (
    value.result.proposed_action_adaptation !== undefined &&
    value.result.proposed_action_adaptation !== null
  ) {
    const parsed = parseActionAdaptation(
      value.result.proposed_action_adaptation,
    );
    if (!parsed) return null;
    proposed_action_adaptation = parsed;
  } else if (value.result.proposed_action_adaptation === null) {
    proposed_action_adaptation = null;
  }

  return {
    assistant_message: value.result.assistant_message,
    ...(quick_choices ? { quick_choices } : {}),
    ...(proposed_substeps ? { proposed_substeps } : {}),
    ...(proposed_action_adaptation !== undefined
      ? { proposed_action_adaptation }
      : {}),
  };
}

function buildMockTimerEndReview(
  substeps: SessionSubstep[],
  note?: string,
): TimerEndReviewResult {
  const total = substeps.length;
  const completed = substeps.filter((s) => s.completed).length;
  const trimmedNote = note?.trim() ?? '';

  if (total > 0 && completed === total) {
    return {
      assistant_message:
        'Toutes vos sous-étapes temporaires sont cochées. L’objectif à 80 % semble atteint, vous pouvez valider sereinement.',
      recommendation: 'Terminer à 80 %',
    };
  }
  if (total > 0 && completed / total >= 0.7) {
    return {
      assistant_message:
        'La majorité de vos sous-étapes est déjà réalisée. Vous pouvez valider à 80 % ou prolonger brièvement si un point essentiel manque.',
      recommendation: 'Terminer à 80 %',
    };
  }
  if (/fatigu|bloqu|plus tard|arrêt/i.test(trimmedNote)) {
    return {
      assistant_message:
        'Votre avancement est sauvegardé. Reporter cette session vous permet de reprendre plus tard sans pression.',
      recommendation: 'Reporter',
    };
  }
  return {
    assistant_message:
      'Vous avez déjà amorcé le travail. Si l’élan est là, vous pouvez continuer sur un nouveau créneau court, sinon valider ou reporter.',
    recommendation: 'Continuer',
  };
}

function buildMockSessionUnblock(
  message: string,
  history: SessionUnblockMessage[] = [],
): SessionUnblockResult {
  const userTurns = history.filter((item) => item.role === 'user').length + 1;
  if (userTurns >= 2 || /découp|étape|trop grand|flou/i.test(message)) {
    return {
      assistant_message:
        'Voici deux très petits pas temporaires pour relancer l’élan sans pression. Souhaitez-vous les ajouter à votre session ?',
      proposed_substeps: [
        'Ouvrir uniquement le document ou support nécessaire',
        'Réaliser une première ébauche de 3 minutes sans chercher la perfection',
      ],
    };
  }
  return {
    assistant_message:
      'Qu’est-ce qui rend cette action difficile à démarrer en ce moment ?',
    quick_choices: [
      'Elle me semble trop grande ou floue',
      'Je manque d’énergie pour m’y mettre',
      'Je ne sais pas par quel tout premier geste commencer',
    ],
  };
}

export function clearWorkSessionStore(): void {
  sessionMemoryStore.clear();
  localSessionCounter = 0;
}

export function resolveSessionDurationMinutes(
  estimatedDurationMinutes?: number | null,
): number {
  if (
    estimatedDurationMinutes !== undefined &&
    estimatedDurationMinutes !== null &&
    Number.isSafeInteger(estimatedDurationMinutes) &&
    estimatedDurationMinutes >= 1
  ) {
    return estimatedDurationMinutes;
  }
  return DEFAULT_SESSION_DURATION_MINUTES;
}

export function validateSessionDuration(
  value: number | string,
): { valid: true; minutes: number } | { valid: false; error: string } {
  const error =
    'La durée doit être un nombre entier positif de minutes (au moins 1 minute).';
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 1) {
      return { valid: false, error };
    }
    return { valid: true, minutes: value };
  }
  if (typeof value !== 'string') {
    return { valid: false, error };
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { valid: false, error };
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return { valid: false, error };
  }
  return { valid: true, minutes: parsed };
}

export async function loadSavedWorkSession(
  client: WorkSessionsClient | null | undefined,
  projectId: string,
  actionId: string,
): Promise<WorkSession | null> {
  if (!projectId.trim() || !actionId.trim()) {
    throw new Error('Identifiants de projet ou d’action invalides.');
  }

  if (client?.from) {
    try {
      const { data, error } = await client
        .from('work_sessions')
        .select(sessionFields)
        .eq('project_id', projectId)
        .eq('action_id', actionId)
        .in('status', ['active', 'paused'])
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error) {
        if (!data) return null;
        const parsed = parseWorkSession(data);
        if (!parsed) {
          throw new Error('Impossible de charger la session de travail.');
        }
        return parsed;
      }
      if (!isMissingTableError(error)) {
        throw new Error('Impossible de charger la session de travail.');
      }
    } catch (caught) {
      if (!isMissingTableError(caught)) {
        throw caught instanceof Error &&
          caught.message === 'Impossible de charger la session de travail.'
          ? caught
          : new Error('Impossible de charger la session de travail.');
      }
    }
  }

  const cached = sessionMemoryStore.get(memoryKey(projectId, actionId));
  if (!cached || cached.status === 'completed') return null;
  return cloneSession(cached);
}

export async function startWorkSession(
  client: WorkSessionsClient | null | undefined,
  input: StartWorkSessionInput,
): Promise<WorkSession> {
  if (!input.projectId.trim() || !input.actionId.trim()) {
    throw new Error('Identifiants de projet ou d’action invalides.');
  }
  const durationCheck = validateSessionDuration(input.durationMinutes);
  if (!durationCheck.valid) {
    throw new Error(durationCheck.error);
  }

  const now = new Date().toISOString();
  const normalizedSubsteps = normalizeSubsteps(input.substeps);
  const totalSeconds = durationCheck.minutes * 60;

  if (client?.from) {
    try {
      const { data, error } = await client
        .from('work_sessions')
        .insert({
          project_id: input.projectId,
          action_id: input.actionId,
          status: 'active',
          planned_duration_minutes: durationCheck.minutes,
          elapsed_seconds: 0,
          remaining_seconds: totalSeconds,
          substeps: normalizedSubsteps,
        })
        .select(sessionFields)
        .single();

      if (!error && data) {
        const parsed = parseWorkSession(data);
        if (parsed) return parsed;
        throw new Error('Impossible de démarrer la session de travail.');
      }
      if (!isMissingTableError(error)) {
        throw new Error('Impossible de démarrer la session de travail.');
      }
    } catch (caught) {
      if (!isMissingTableError(caught)) {
        throw caught instanceof Error &&
          caught.message === 'Impossible de démarrer la session de travail.'
          ? caught
          : new Error('Impossible de démarrer la session de travail.');
      }
    }
  }

  localSessionCounter += 1;
  const session: WorkSession = {
    id: `local-session-${localSessionCounter}`,
    project_id: input.projectId,
    action_id: input.actionId,
    status: 'active',
    planned_duration_minutes: durationCheck.minutes,
    elapsed_seconds: 0,
    remaining_seconds: totalSeconds,
    substeps: normalizedSubsteps,
    started_at: now,
    updated_at: now,
    paused_at: null,
    completed_at: null,
  };
  sessionMemoryStore.set(
    memoryKey(input.projectId, input.actionId),
    cloneSession(session),
  );
  return session;
}

export async function saveWorkSessionProgress(
  client: WorkSessionsClient | null | undefined,
  session: WorkSession,
  mode: WorkSessionSaveMode,
): Promise<WorkSession> {
  if (!session.id.trim() || !session.project_id.trim() || !session.action_id.trim()) {
    throw new Error('La session de travail est invalide.');
  }

  const now = new Date().toISOString();
  const nextStatus: SessionStatus =
    mode === 'finish'
      ? 'completed'
      : mode === 'pause' || mode === 'resume_later' || mode === 'project_switch'
        ? 'paused'
        : 'active';

  const nextSession: WorkSession = {
    ...session,
    status: nextStatus,
    elapsed_seconds: Math.max(0, Math.floor(session.elapsed_seconds)),
    remaining_seconds: Math.max(0, Math.floor(session.remaining_seconds)),
    substeps: normalizeSubsteps(session.substeps),
    updated_at: now,
    paused_at: nextStatus === 'paused' ? now : null,
    completed_at: nextStatus === 'completed' ? now : null,
  };

  if (client?.from) {
    try {
      const { data, error } = await client
        .from('work_sessions')
        .update({
          status: nextSession.status,
          planned_duration_minutes: nextSession.planned_duration_minutes,
          elapsed_seconds: nextSession.elapsed_seconds,
          remaining_seconds: nextSession.remaining_seconds,
          substeps: nextSession.substeps,
          paused_at: nextSession.paused_at,
          completed_at: nextSession.completed_at,
        })
        .eq('id', session.id)
        .eq('project_id', session.project_id)
        .select(sessionFields)
        .single();

      if (!error && data) {
        const parsed = parseWorkSession(data);
        if (parsed) return parsed;
        throw new Error('Impossible d’enregistrer la session de travail.');
      }
      if (!isMissingTableError(error)) {
        throw new Error('Impossible d’enregistrer la session de travail.');
      }
    } catch (caught) {
      if (!isMissingTableError(caught)) {
        throw caught instanceof Error &&
          caught.message === 'Impossible d’enregistrer la session de travail.'
          ? caught
          : new Error('Impossible d’enregistrer la session de travail.');
      }
    }
  }

  sessionMemoryStore.set(
    memoryKey(nextSession.project_id, nextSession.action_id),
    cloneSession(nextSession),
  );
  return cloneSession(nextSession);
}

export async function requestTimerEndReview(
  client: WorkSessionsClient | null | undefined,
  input: TimerEndReviewInput,
): Promise<TimerEndReviewResult> {
  if (
    !isUuid(input.projectId) ||
    !isUuid(input.actionId) ||
    !Array.isArray(input.substeps) ||
    (input.note !== undefined &&
      (typeof input.note !== 'string' || input.note.length > 1_200))
  ) {
    throw new Error('La demande de bilan de fin de minuteur est invalide.');
  }

  const trimmedNote = input.note?.trim();
  const payloadSubsteps = input.substeps.slice(0, 30).map((item) => ({
    title: item.title.trim().slice(0, 200),
    completed: Boolean(item.completed),
  }));

  if (!client?.functions?.invoke) {
    return buildMockTimerEndReview(input.substeps, trimmedNote);
  }

  let response: Awaited<
    ReturnType<NonNullable<WorkSessionsClient['functions']>['invoke']>
  >;
  try {
    response = await client.functions.invoke('ai-gateway/timer-review', {
      body: {
        input: {
          project_id: input.projectId,
          action_id: input.actionId,
          substeps: payloadSubsteps,
          ...(trimmedNote ? { note: trimmedNote } : {}),
        },
      },
    });
  } catch (caught) {
    if (isMissingRouteError(caught)) {
      return buildMockTimerEndReview(input.substeps, trimmedNote);
    }
    throw new Error(
      'L’analyse IA de fin de minuteur est momentanément indisponible.',
    );
  }

  if (response.error) {
    if (isMissingRouteError(response.error)) {
      return buildMockTimerEndReview(input.substeps, trimmedNote);
    }
    throw new Error(
      'L’analyse IA de fin de minuteur est momentanément indisponible.',
    );
  }

  const parsed = parseTimerEndReviewResult(response.data);
  if (!parsed) {
    throw new Error(
      'La réponse de l’assistant est indisponible. Choisissez librement ci-dessous.',
    );
  }
  return parsed;
}

export async function requestSessionUnblock(
  client: WorkSessionsClient | null | undefined,
  input: SessionUnblockInput,
): Promise<SessionUnblockResult> {
  if (
    !isUuid(input.projectId) ||
    !isUuid(input.stepId) ||
    typeof input.message !== 'string' ||
    !input.message.trim() ||
    input.message.length > 4_000
  ) {
    throw new Error('La demande d’aide est invalide.');
  }

  const validatedHistory =
    input.history !== undefined ? validateHistory(input.history) : undefined;
  const payloadSubsteps = input.substeps
    ? input.substeps.slice(0, 30).map((item) => ({
        title: item.title.trim().slice(0, 200),
        completed: Boolean(item.completed),
      }))
    : undefined;

  if (!client?.functions?.invoke) {
    return buildMockSessionUnblock(input.message, validatedHistory);
  }

  let response: Awaited<
    ReturnType<NonNullable<WorkSessionsClient['functions']>['invoke']>
  >;
  try {
    response = await client.functions.invoke('ai-gateway/session-unblock', {
      body: {
        input: {
          project_id: input.projectId,
          step_id: input.stepId,
          message: input.message.trim(),
          ...(validatedHistory ? { history: validatedHistory } : {}),
          ...(payloadSubsteps ? { substeps: payloadSubsteps } : {}),
        },
      },
    });
  } catch (caught) {
    if (isMissingRouteError(caught)) {
      return buildMockSessionUnblock(input.message, validatedHistory);
    }
    throw new Error('L’aide IA est momentanément indisponible. Réessayez.');
  }

  if (response.error) {
    if (isMissingRouteError(response.error)) {
      return buildMockSessionUnblock(input.message, validatedHistory);
    }
    throw new Error('L’aide IA est momentanément indisponible. Réessayez.');
  }

  const parsed = parseSessionUnblockResult(response.data);
  if (!parsed) {
    throw new Error('La réponse d’aide est indisponible. Réessayez.');
  }
  return parsed;
}
