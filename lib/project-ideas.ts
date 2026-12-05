import type { SupabaseClient } from '@supabase/supabase-js';
import { saveProjectStep, type ProjectStep } from './project-steps';

export type IdeaStatus = 'En attente' | 'Intégrée' | 'Mise de côté';

export interface ProjectIdea {
  id: string;
  project_id: string;
  content: string;
  status: IdeaStatus;
  integrated_step_id: string | null;
  created_at: string;
  updated_at: string;
}

export type IdeaReviewDecisionType = 'existing_step' | 'new_step' | 'sideline';

export interface IdeaReviewRecommendation {
  decision: IdeaReviewDecisionType;
  reason: string;
  target_step_id?: string | null;
  target_step_name?: string | null;
  new_step?: {
    name: string;
    description: string;
  } | null;
}

export interface IdeaReviewResult {
  assistant_message: string;
  recommendation: IdeaReviewRecommendation;
}

export type IntegrateIdeaTarget =
  | { type: 'existing_step'; stepId: string }
  | { type: 'new_step'; name: string; description?: string };

export type ProjectIdeasClient = Pick<
  Partial<SupabaseClient>,
  'from' | 'rpc' | 'functions'
>;

const ideaFields =
  'id, project_id, content, status, integrated_step_id, created_at, updated_at';

const ideaMemoryStore = new Map<string, ProjectIdea[]>();
let localIdeaCounter = 0;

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

function parseIdea(value: unknown): ProjectIdea | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.project_id !== 'string' ||
    typeof value.content !== 'string' ||
    !value.content.trim() ||
    (value.status !== 'En attente' &&
      value.status !== 'Intégrée' &&
      value.status !== 'Mise de côté') ||
    (value.integrated_step_id !== null &&
      value.integrated_step_id !== undefined &&
      typeof value.integrated_step_id !== 'string') ||
    typeof value.created_at !== 'string' ||
    typeof value.updated_at !== 'string'
  ) {
    return null;
  }
  return {
    id: value.id,
    project_id: value.project_id,
    content: value.content,
    status: value.status,
    integrated_step_id: value.integrated_step_id ?? null,
    created_at: value.created_at,
    updated_at: value.updated_at,
  };
}

function parseIdeaReviewResult(
  value: unknown,
  expectedOperation: 'review_idea' | 'reexamine_idea',
): IdeaReviewResult | null {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['operation', 'result']) ||
    value.operation !== expectedOperation ||
    !isRecord(value.result) ||
    !hasOnlyKeys(value.result, ['assistant_message', 'recommendation']) ||
    typeof value.result.assistant_message !== 'string' ||
    !value.result.assistant_message.trim() ||
    !isRecord(value.result.recommendation) ||
    !hasOnlyKeys(value.result.recommendation, [
      'decision',
      'reason',
      'target_step_id',
      'target_step_name',
      'new_step',
    ])
  ) {
    return null;
  }

  const rec = value.result.recommendation;
  const rawDecision =
    rec.decision === 'keep_sidelined' ? 'sideline' : rec.decision;
  if (
    rawDecision !== 'existing_step' &&
    rawDecision !== 'new_step' &&
    rawDecision !== 'sideline'
  ) {
    return null;
  }
  if (typeof rec.reason !== 'string' || !rec.reason.trim()) {
    return null;
  }

  let new_step: { name: string; description: string } | null | undefined;
  if (rec.new_step !== undefined && rec.new_step !== null) {
    if (
      !isRecord(rec.new_step) ||
      !hasOnlyKeys(rec.new_step, ['name', 'description']) ||
      typeof rec.new_step.name !== 'string' ||
      !rec.new_step.name.trim() ||
      typeof rec.new_step.description !== 'string'
    ) {
      return null;
    }
    new_step = {
      name: rec.new_step.name.trim(),
      description: rec.new_step.description.trim(),
    };
  } else if (rec.new_step === null) {
    new_step = null;
  }

  if (
    rec.target_step_id !== undefined &&
    rec.target_step_id !== null &&
    typeof rec.target_step_id !== 'string'
  ) {
    return null;
  }
  if (
    rec.target_step_name !== undefined &&
    rec.target_step_name !== null &&
    typeof rec.target_step_name !== 'string'
  ) {
    return null;
  }

  return {
    assistant_message: value.result.assistant_message,
    recommendation: {
      decision: rawDecision,
      reason: rec.reason.trim(),
      ...(rec.target_step_id !== undefined
        ? { target_step_id: rec.target_step_id }
        : {}),
      ...(rec.target_step_name !== undefined
        ? { target_step_name: rec.target_step_name }
        : {}),
      ...(new_step !== undefined ? { new_step } : {}),
    },
  };
}

function getMemoryIdeas(projectId: string): ProjectIdea[] {
  return (ideaMemoryStore.get(projectId) ?? []).map((idea) => ({ ...idea }));
}

function updateMemoryIdea(
  projectId: string,
  ideaId: string,
  updater: (idea: ProjectIdea) => ProjectIdea,
): ProjectIdea | null {
  const existing = ideaMemoryStore.get(projectId) ?? [];
  const index = existing.findIndex((item) => item.id === ideaId);
  if (index === -1) return null;
  const updated = updater(existing[index]);
  const next = [...existing];
  next[index] = updated;
  ideaMemoryStore.set(projectId, next);
  return { ...updated };
}

function buildMockIdeaReview(
  ideaContent: string,
  mode: 'review' | 'reexamine',
): IdeaReviewResult {
  const shortTitle = ideaContent.trim().slice(0, 60);
  if (mode === 'reexamine') {
    return {
      assistant_message:
        'Cette idée mise de côté reste optionnelle : vous pouvez la réintégrer si le moment est opportun, ou la conserver de côté.',
      recommendation: {
        decision: 'sideline',
        reason:
          'Conserver de côté tant que l’étape en cours reste prioritaire, ou intégrer dans une étape à venir.',
        new_step: {
          name: shortTitle,
          description: ideaContent.trim(),
        },
      },
    };
  }
  return {
    assistant_message:
      'Vous pouvez intégrer cette idée dans une nouvelle étape à venir ou la mettre de côté pour ne pas disperser l’étape actuelle.',
    recommendation: {
      decision: 'new_step',
      reason:
        'Créer une étape « À venir » préserve la concentration sur l’action en cours tout en gardant cette piste.',
      new_step: {
        name: shortTitle,
        description: ideaContent.trim(),
      },
    },
  };
}

async function persistIdeaUpdate(
  client: ProjectIdeasClient | null | undefined,
  projectId: string,
  ideaId: string,
  patch: { status: IdeaStatus; integrated_step_id: string | null },
): Promise<ProjectIdea> {
  if (client?.from) {
    try {
      const { data, error } = await client
        .from('project_ideas')
        .update(patch)
        .eq('id', ideaId)
        .eq('project_id', projectId)
        .select(ideaFields)
        .single();

      if (!error && data) {
        const parsed = parseIdea(data);
        if (parsed) return parsed;
        throw new Error('Impossible de mettre à jour cette idée.');
      }
      if (!isMissingTableError(error)) {
        throw new Error('Impossible de mettre à jour cette idée.');
      }
    } catch (caught) {
      if (!isMissingTableError(caught)) {
        throw caught instanceof Error &&
          caught.message === 'Impossible de mettre à jour cette idée.'
          ? caught
          : new Error('Impossible de mettre à jour cette idée.');
      }
    }
  }

  const now = new Date().toISOString();
  const updated = updateMemoryIdea(projectId, ideaId, (idea) => ({
    ...idea,
    status: patch.status,
    integrated_step_id: patch.integrated_step_id,
    updated_at: now,
  }));
  if (!updated) {
    throw new Error('Idée introuvable pour ce projet.');
  }
  return updated;
}

export function clearProjectIdeasStore(): void {
  ideaMemoryStore.clear();
  localIdeaCounter = 0;
}

export async function captureQuickIdea(
  client: ProjectIdeasClient | null | undefined,
  projectId: string,
  content: string,
): Promise<ProjectIdea> {
  if (!projectId.trim()) {
    throw new Error('Le projet de l’idée est requis.');
  }
  const trimmed = typeof content === 'string' ? content.trim() : '';
  if (!trimmed) {
    throw new Error('Veuillez saisir une idée avant d’enregistrer.');
  }

  if (client?.from) {
    try {
      const { data, error } = await client
        .from('project_ideas')
        .insert({
          project_id: projectId,
          content: trimmed,
          status: 'En attente',
          integrated_step_id: null,
        })
        .select(ideaFields)
        .single();

      if (!error && data) {
        const parsed = parseIdea(data);
        if (parsed) return parsed;
        throw new Error('Impossible d’enregistrer cette idée.');
      }
      if (!isMissingTableError(error)) {
        throw new Error('Impossible d’enregistrer cette idée.');
      }
    } catch (caught) {
      if (!isMissingTableError(caught)) {
        throw caught instanceof Error &&
          caught.message === 'Impossible d’enregistrer cette idée.'
          ? caught
          : new Error('Impossible d’enregistrer cette idée.');
      }
    }
  }

  localIdeaCounter += 1;
  const now = new Date().toISOString();
  const idea: ProjectIdea = {
    id: `local-idea-${localIdeaCounter}`,
    project_id: projectId,
    content: trimmed,
    status: 'En attente',
    integrated_step_id: null,
    created_at: now,
    updated_at: now,
  };
  const existing = ideaMemoryStore.get(projectId) ?? [];
  ideaMemoryStore.set(projectId, [...existing, idea]);
  return { ...idea };
}

export async function loadProjectIdeas(
  client: ProjectIdeasClient | null | undefined,
  projectId: string,
  status?: IdeaStatus,
): Promise<ProjectIdea[]> {
  if (!projectId.trim()) {
    throw new Error('Identifiant de projet invalide.');
  }

  if (client?.from) {
    try {
      let query = client
        .from('project_ideas')
        .select(ideaFields)
        .eq('project_id', projectId);
      if (status) {
        query = query.eq('status', status);
      }
      const { data, error } = await query.order('created_at', {
        ascending: true,
      });

      if (!error && Array.isArray(data)) {
        const parsed: ProjectIdea[] = [];
        for (const item of data) {
          const idea = parseIdea(item);
          if (!idea) {
            throw new Error('Impossible de charger les idées du projet.');
          }
          parsed.push(idea);
        }
        return parsed;
      }
      if (!isMissingTableError(error)) {
        throw new Error('Impossible de charger les idées du projet.');
      }
    } catch (caught) {
      if (!isMissingTableError(caught)) {
        throw caught instanceof Error &&
          caught.message === 'Impossible de charger les idées du projet.'
          ? caught
          : new Error('Impossible de charger les idées du projet.');
      }
    }
  }

  const ideas = getMemoryIdeas(projectId);
  return status ? ideas.filter((idea) => idea.status === status) : ideas;
}

export async function integrateIdeaIntoStep(
  client: ProjectIdeasClient | null | undefined,
  projectId: string,
  ideaId: string,
  target: IntegrateIdeaTarget,
): Promise<{ idea: ProjectIdea; createdStep?: ProjectStep }> {
  if (!projectId.trim() || !ideaId.trim()) {
    throw new Error('Identifiants invalides pour intégrer cette idée.');
  }

  if (target.type === 'existing_step') {
    if (!target.stepId.trim()) {
      throw new Error('Choisissez une étape existante non terminée.');
    }
    if (client?.from) {
      const { data: step, error } = await client
        .from('project_steps')
        .select('id, project_id, status')
        .eq('id', target.stepId)
        .eq('project_id', projectId)
        .maybeSingle();
      if (
        error ||
        !step ||
        (step.status !== 'En cours' && step.status !== 'À venir')
      ) {
        throw new Error(
          'Choisissez une étape existante en cours ou à venir de ce projet.',
        );
      }
    }
    const idea = await persistIdeaUpdate(client, projectId, ideaId, {
      status: 'Intégrée',
      integrated_step_id: target.stepId,
    });
    return { idea };
  }

  const stepName = target.name.trim();
  if (!stepName) {
    throw new Error('Le nom de la nouvelle étape est requis.');
  }
  if (!client?.from) {
    throw new Error('Impossible de créer la nouvelle étape.');
  }

  const createdStep = await saveProjectStep(
    client as Pick<SupabaseClient, 'from' | 'rpc'>,
    {
      project_id: projectId,
      name: stepName,
      description: target.description?.trim() ?? '',
      milestone_date: null,
      status: 'À venir',
    },
  );
  const idea = await persistIdeaUpdate(client, projectId, ideaId, {
    status: 'Intégrée',
    integrated_step_id: createdStep.id,
  });
  return { idea, createdStep };
}

export async function sidelineIdea(
  client: ProjectIdeasClient | null | undefined,
  projectId: string,
  ideaId: string,
): Promise<ProjectIdea> {
  if (!projectId.trim() || !ideaId.trim()) {
    throw new Error('Identifiants invalides pour mettre cette idée de côté.');
  }
  return persistIdeaUpdate(client, projectId, ideaId, {
    status: 'Mise de côté',
    integrated_step_id: null,
  });
}

async function requestIdeaGateway(
  client: ProjectIdeasClient | null | undefined,
  route: 'ai-gateway/review-idea' | 'ai-gateway/reexamine-idea',
  operation: 'review_idea' | 'reexamine_idea',
  mode: 'review' | 'reexamine',
  projectId: string,
  ideaId: string,
  message?: string,
): Promise<IdeaReviewResult> {
  if (
    !isUuid(projectId) ||
    !isUuid(ideaId) ||
    (message !== undefined &&
      (typeof message !== 'string' || message.length > 4_000))
  ) {
    throw new Error('La demande d’analyse d’idée est invalide.');
  }

  const trimmedMessage = message?.trim();

  if (!client?.functions?.invoke) {
    const localIdeas = getMemoryIdeas(projectId);
    const idea = localIdeas.find((item) => item.id === ideaId);
    return buildMockIdeaReview(idea?.content ?? 'Nouvelle étape envisagée', mode);
  }

  let response: Awaited<
    ReturnType<NonNullable<ProjectIdeasClient['functions']>['invoke']>
  >;
  try {
    response = await client.functions.invoke(route, {
      body: {
        input: {
          project_id: projectId,
          idea_id: ideaId,
          ...(trimmedMessage ? { message: trimmedMessage } : {}),
        },
      },
    });
  } catch (caught) {
    if (isMissingRouteError(caught)) {
      const localIdeas = getMemoryIdeas(projectId);
      const idea = localIdeas.find((item) => item.id === ideaId);
      return buildMockIdeaReview(
        idea?.content ?? 'Nouvelle étape envisagée',
        mode,
      );
    }
    throw new Error(
      'L’analyse IA de cette idée est momentanément indisponible.',
    );
  }

  if (response.error) {
    if (isMissingRouteError(response.error)) {
      const localIdeas = getMemoryIdeas(projectId);
      const idea = localIdeas.find((item) => item.id === ideaId);
      return buildMockIdeaReview(
        idea?.content ?? 'Nouvelle étape envisagée',
        mode,
      );
    }
    throw new Error(
      'L’analyse IA de cette idée est momentanément indisponible.',
    );
  }

  const parsed = parseIdeaReviewResult(response.data, operation);
  if (!parsed) {
    throw new Error('La recommandation de l’assistant est indisponible.');
  }
  return parsed;
}

export async function requestIdeaReview(
  client: ProjectIdeasClient | null | undefined,
  projectId: string,
  ideaId: string,
  message?: string,
): Promise<IdeaReviewResult> {
  return requestIdeaGateway(
    client,
    'ai-gateway/review-idea',
    'review_idea',
    'review',
    projectId,
    ideaId,
    message,
  );
}

export async function requestReexamineIdea(
  client: ProjectIdeasClient | null | undefined,
  projectId: string,
  ideaId: string,
  message?: string,
): Promise<IdeaReviewResult> {
  return requestIdeaGateway(
    client,
    'ai-gateway/reexamine-idea',
    'reexamine_idea',
    'reexamine',
    projectId,
    ideaId,
    message,
  );
}
