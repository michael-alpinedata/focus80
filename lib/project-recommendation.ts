import type { SupabaseClient } from '@supabase/supabase-js';
import type { EnergyCheckIn } from './energy-check-ins';
import type { Project, ProjectImportance } from './projects';

export const ACTIVE_PROJECT_SUGGESTION_THRESHOLD = 5;

export type RecommendationFeedbackType = 'dismissed' | 'chose_alternative';

export interface ProjectRecommendationFeedback {
  id: string;
  recommended_project_id: string;
  chosen_project_id: string | null;
  feedback_type: RecommendationFeedbackType;
  reason: string | null;
  created_at: string;
}

export interface ProjectRecommendationItem {
  project_id: string;
  project_title: string;
  domain_name: string | null;
  justification: string;
  used_factors: string[];
}

export interface ProjectRecommendationResult {
  assistant_message: string;
  recommendation: ProjectRecommendationItem | null;
}

export type EnergyAdaptationLevel =
  | 'normal'
  | 'action très légère'
  | 'repos complet';

export type EnergyActionNature = 'simple/mécanique' | 'exigeante' | 'repos';

export interface EnergyAdaptationProposal {
  level: EnergyAdaptationLevel;
  workload_summary: string;
  action_nature: EnergyActionNature;
  recommended_duration_minutes: number | null;
  justification: string;
}

export interface EnergyAdaptationResult {
  assistant_message: string;
  adaptation: EnergyAdaptationProposal | null;
}

export interface RestDayRecord {
  id: string;
  rest_date: string;
  accepted_at: string;
}

export interface DomainActiveCount {
  domainId: string;
  domainName: string;
  activeCount: number;
}

export interface PortfolioBalanceSummary {
  activeCount: number;
  threshold: number;
  exceedsThreshold: boolean;
  domainCounts: DomainActiveCount[];
  imbalancedDomains: string[];
  suggestion: string | null;
}

export type RecommendationClient = Pick<
  Partial<SupabaseClient>,
  'from' | 'rpc' | 'functions'
>;

export type ProjectWithOptionalActivity = Project & {
  last_activity_at?: string | null;
  created_at?: string | null;
  progress?: number | null;
};

const feedbackMemoryStore: ProjectRecommendationFeedback[] = [];
const restDayMemoryStore = new Map<string, RestDayRecord>();
let localFeedbackCounter = 0;
let localRestCounter = 0;

const PUNCTUAL_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const PATTERN_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isMissingRelationError(error: unknown): boolean {
  if (!error) return false;
  const text =
    error instanceof Error
      ? error.message
      : isRecord(error) && typeof error.message === 'string'
        ? error.message
        : '';
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /does not exist|schema cache|could not find the table/i.test(text)
  );
}

function isMissingRouteError(error: unknown): boolean {
  if (!error) return false;
  if (isRecord(error)) {
    if (error.status === 404) return true;
    if (isRecord(error.context) && error.context.status === 404) return true;
    const msg = typeof error.message === 'string' ? error.message : '';
    if (/404|not found|unknown path|unknown operation/i.test(msg)) return true;
  }
  if (error instanceof Error) {
    return /404|not found|unknown path|unknown operation/i.test(error.message);
  }
  return false;
}

export function clearRecommendationStores(): void {
  feedbackMemoryStore.length = 0;
  restDayMemoryStore.clear();
  localFeedbackCounter = 0;
  localRestCounter = 0;
}

export function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayCheckIn(
  checkIns: EnergyCheckIn[],
  now: Date = new Date(),
): EnergyCheckIn | null {
  const today = toLocalDateString(now);
  const matching = checkIns
    .filter((entry) => toLocalDateString(new Date(entry.created_at)) === today)
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  return matching[0] ?? null;
}

export function evaluatePortfolioBalance(
  projects: Project[],
): PortfolioBalanceSummary {
  const activeProjects = projects.filter((project) => project.status === 'Actif');
  const domainMap = new Map<string, DomainActiveCount>();

  for (const project of activeProjects) {
    const domainId = project.life_domain_id;
    const domainName = project.life_domain?.name ?? 'Autre';
    const existing = domainMap.get(domainId);
    if (existing) {
      existing.activeCount += 1;
    } else {
      domainMap.set(domainId, { domainId, domainName, activeCount: 1 });
    }
  }

  const domainCounts = Array.from(domainMap.values());
  const activeCount = activeProjects.length;
  const exceedsThreshold = activeCount > ACTIVE_PROJECT_SUGGESTION_THRESHOLD;

  const imbalancedDomains: string[] = [];
  if (domainCounts.length >= 2 && activeCount >= 3) {
    const maxCount = Math.max(...domainCounts.map((item) => item.activeCount));
    const minCount = Math.min(...domainCounts.map((item) => item.activeCount));
    if (maxCount - minCount >= 2) {
      for (const item of domainCounts) {
        if (item.activeCount === minCount) {
          imbalancedDomains.push(item.domainName);
        }
      }
    }
  }

  const parts: string[] = [];
  if (exceedsThreshold) {
    parts.push(
      `Vous menez actuellement ${activeCount} projets actifs (repère conseillé : ${ACTIVE_PROJECT_SUGGESTION_THRESHOLD}). Si vous sentez une dispersion, vous pouvez concentrer votre attention sur 1 ou 2 priorités du moment sans rien bloquer.`,
    );
  }
  if (imbalancedDomains.length > 0) {
    parts.push(
      `Certains domaines sont moins représentés récemment (${imbalancedDomains.join(', ')}). Les recommandations peuvent favoriser un meilleur équilibre.`,
    );
  }

  return {
    activeCount,
    threshold: ACTIVE_PROJECT_SUGGESTION_THRESHOLD,
    exceedsThreshold,
    domainCounts,
    imbalancedDomains,
    suggestion: parts.length > 0 ? parts.join(' ') : null,
  };
}

export async function loadRecommendationFeedback(
  client: RecommendationClient,
): Promise<ProjectRecommendationFeedback[]> {
  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('project_recommendation_feedback')
        .select(
          'id, recommended_project_id, chosen_project_id, feedback_type, reason, created_at',
        )
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data as ProjectRecommendationFeedback[];
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de charger les retours de recommandation.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de charger les retours de recommandation.');
      }
    }
  }
  return [...feedbackMemoryStore];
}

export async function recordRecommendationFeedback(
  client: RecommendationClient,
  input: {
    recommendedProjectId: string;
    chosenProjectId?: string | null;
    feedbackType: RecommendationFeedbackType;
    reason?: string;
  },
): Promise<ProjectRecommendationFeedback> {
  if (!isUuid(input.recommendedProjectId)) {
    throw new Error('Identifiant de projet recommandé invalide.');
  }
  if (input.chosenProjectId && !isUuid(input.chosenProjectId)) {
    throw new Error('Identifiant de projet choisi invalide.');
  }
  const normalizedReason = input.reason?.trim() || null;

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('project_recommendation_feedback')
        .insert({
          recommended_project_id: input.recommendedProjectId,
          chosen_project_id: input.chosenProjectId ?? null,
          feedback_type: input.feedbackType,
          reason: normalizedReason,
        })
        .select(
          'id, recommended_project_id, chosen_project_id, feedback_type, reason, created_at',
        )
        .single();

      if (!error && data) {
        return data as ProjectRecommendationFeedback;
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible d’enregistrer ce retour.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible d’enregistrer ce retour.');
      }
    }
  }

  localFeedbackCounter += 1;
  const fallback: ProjectRecommendationFeedback = {
    id: `local-feedback-${localFeedbackCounter}`,
    recommended_project_id: input.recommendedProjectId,
    chosen_project_id: input.chosenProjectId ?? null,
    feedback_type: input.feedbackType,
    reason: normalizedReason,
    created_at: new Date().toISOString(),
  };
  feedbackMemoryStore.unshift(fallback);
  return fallback;
}

const KNOWN_IMPORTANCE: Record<ProjectImportance, number> = {
  Prioritaire: 3,
  Important: 2,
  Secondaire: 1,
};

function computeFallbackRecommendation(
  projects: ProjectWithOptionalActivity[],
  todayCheckIn: EnergyCheckIn | null,
  feedback: ProjectRecommendationFeedback[],
  now: Date = new Date(),
): ProjectRecommendationResult {
  const activeProjects = projects.filter((project) => project.status === 'Actif');
  if (activeProjects.length === 0) {
    return {
      assistant_message:
        'Aucun projet actif pour le moment. Créez un projet quand vous êtes prêt.',
      recommendation: null,
    };
  }

  const nowMs = now.getTime();
  const scored = activeProjects.map((project, index) => {
    let rank = 0;
    const factors: string[] = [];

    const impWeight =
      KNOWN_IMPORTANCE[project.importance as ProjectImportance] ?? 0;
    if (impWeight > 0) {
      rank += impWeight * 25;
      factors.push(`importance ${project.importance}`);
    }

    if (project.deadline) {
      const deadlineMs = new Date(`${project.deadline}T12:00:00Z`).getTime();
      const daysLeft = Math.ceil((deadlineMs - nowMs) / (24 * 60 * 60 * 1000));
      const urgency = Math.max(0, 30 - Math.max(0, daysLeft));
      rank += urgency;
      factors.push(
        daysLeft <= 0
          ? 'échéance très proche'
          : `échéance dans ${daysLeft} j`,
      );
    }

    const activitySource = project.last_activity_at ?? project.created_at ?? null;
    if (activitySource) {
      const daysIdle = Math.max(
        0,
        Math.floor((nowMs - new Date(activitySource).getTime()) / (24 * 60 * 60 * 1000)),
      );
      if (daysIdle >= 3) {
        rank += Math.min(20, daysIdle * 2);
        factors.push(`sans activité depuis ${daysIdle} j`);
      }
    }

    if (typeof project.progress === 'number' && Number.isFinite(project.progress)) {
      factors.push(`avancement ${Math.round(project.progress)} %`);
      if (project.progress > 0 && project.progress < 100) {
        rank += 5;
      }
    }

    if (todayCheckIn) {
      factors.push(`énergie du jour ${todayCheckIn.energy}/5`);
      if (todayCheckIn.energy <= 2 && impWeight === 1) {
        rank += 8;
      }
    }

    const projectFeedback = feedback.filter(
      (item) => item.recommended_project_id === project.id,
    );
    const hasRecent24hRefusal = projectFeedback.some(
      (item) => nowMs - new Date(item.created_at).getTime() < PUNCTUAL_COOLDOWN_MS,
    );
    const recent14dCount = projectFeedback.filter(
      (item) => nowMs - new Date(item.created_at).getTime() < PATTERN_WINDOW_MS,
    ).length;

    if (hasRecent24hRefusal) {
      rank -= 90;
    }
    if (recent14dCount >= 3) {
      rank -= 25;
    }

    return { project, rank, factors, index };
  });

  scored.sort((a, b) => b.rank - a.rank || a.index - b.index);
  const top = scored[0];
  const factorSummary =
    top.factors.length > 0
      ? `Basé sur : ${top.factors.join(', ')}.`
      : 'Projet actif prêt à être poursuivi.';

  return {
    assistant_message: factorSummary,
    recommendation: {
      project_id: top.project.id,
      project_title: top.project.title,
      domain_name: top.project.life_domain?.name ?? null,
      justification: factorSummary,
      used_factors: top.factors,
    },
  };
}

function parseRecommendationResponse(
  data: unknown,
): ProjectRecommendationResult | null {
  if (
    !isRecord(data) ||
    data.operation !== 'project_recommendation' ||
    !isRecord(data.result) ||
    typeof data.result.assistant_message !== 'string'
  ) {
    return null;
  }

  const rawRec = data.result.recommendation;
  if (rawRec === null) {
    return {
      assistant_message: data.result.assistant_message,
      recommendation: null,
    };
  }
  if (
    !isRecord(rawRec) ||
    typeof rawRec.project_id !== 'string' ||
    typeof rawRec.project_title !== 'string' ||
    typeof rawRec.justification !== 'string' ||
    !Array.isArray(rawRec.used_factors)
  ) {
    return null;
  }
  return {
    assistant_message: data.result.assistant_message,
    recommendation: {
      project_id: rawRec.project_id,
      project_title: rawRec.project_title,
      domain_name:
        typeof rawRec.domain_name === 'string' ? rawRec.domain_name : null,
      justification: rawRec.justification,
      used_factors: rawRec.used_factors.filter(
        (item): item is string => typeof item === 'string',
      ),
    },
  };
}

export async function requestProjectRecommendation(
  client: RecommendationClient,
  context?: {
    projects?: ProjectWithOptionalActivity[];
    todayCheckIn?: EnergyCheckIn | null;
    feedback?: ProjectRecommendationFeedback[];
    now?: Date;
  },
): Promise<ProjectRecommendationResult> {
  const localProjects = context?.projects ?? [];
  const activeCount = localProjects.filter((p) => p.status === 'Actif').length;
  if (context?.projects && activeCount === 0) {
    return {
      assistant_message:
        'Aucun projet actif pour le moment. Créez un projet quand vous êtes prêt.',
      recommendation: null,
    };
  }

  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/project-recommendation',
        {
          body: { input: { local_date: toLocalDateString(context?.now) } },
        },
      );
      if (!response.error && response.data) {
        const parsed = parseRecommendationResponse(response.data);
        if (parsed) return parsed;
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('Impossible de charger la recommandation de projet.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de charger la recommandation de projet.');
      }
    }
  }

  const feedback =
    context?.feedback ?? (await loadRecommendationFeedback(client));
  return computeFallbackRecommendation(
    localProjects,
    context?.todayCheckIn ?? null,
    feedback,
    context?.now,
  );
}

function computeFallbackEnergyAdaptation(
  todayCheckIn: EnergyCheckIn | null,
  projects: Project[],
): EnergyAdaptationResult {
  if (!todayCheckIn) {
    return {
      assistant_message:
        'Aucun check-in enregistré aujourd’hui. Faites votre check-in pour une adaptation fine, ou avancez librement à votre rythme.',
      adaptation: null,
    };
  }

  const hasStressOrOverload =
    todayCheckIn.mental_states.includes('Stressé') ||
    todayCheckIn.mental_states.includes('Découragé') ||
    todayCheckIn.mental_states.includes('Dispersé');
  const hasUrgentDeadline = projects.some(
    (p) =>
      p.status === 'Actif' &&
      p.importance === 'Prioritaire' &&
      p.deadline !== null,
  );

  if (
    todayCheckIn.energy === 1 &&
    (hasStressOrOverload || !hasUrgentDeadline)
  ) {
    return {
      assistant_message:
        'Votre énergie physique est au plus bas aujourd’hui. Une vraie pause permet de préserver votre élan durablement.',
      adaptation: {
        level: 'repos complet',
        workload_summary: 'Repos complet recommandé aujourd’hui',
        action_nature: 'repos',
        recommended_duration_minutes: null,
        justification: `Énergie ${todayCheckIn.energy}/5 (${todayCheckIn.mental_states.join(', ')}) : préserver votre récupération sans perte pour vos projets.`,
      },
    };
  }

  if (todayCheckIn.energy <= 2 || hasStressOrOverload) {
    return {
      assistant_message:
        'Un format court et concret vous aidera à avancer sans surcharge aujourd’hui.',
      adaptation: {
        level: 'action très légère',
        workload_summary: 'Une petite session courte suffit aujourd’hui',
        action_nature: 'simple/mécanique',
        recommended_duration_minutes: 10,
        justification: `Énergie ${todayCheckIn.energy}/5 (${todayCheckIn.mental_states.join(', ')}) : privilégier une action simple et courte (10 min).`,
      },
    };
  }

  return {
    assistant_message:
      'Votre niveau d’énergie permet une session de travail normale et ciblée.',
    adaptation: {
      level: 'normal',
      workload_summary: 'Rythme normal sur votre prochaine action',
      action_nature: 'exigeante',
      recommended_duration_minutes: 25,
      justification: `Énergie ${todayCheckIn.energy}/5 (${todayCheckIn.mental_states.join(', ')}) : conditions favorables pour une session de 25 min.`,
    },
  };
}

function parseEnergyAdaptationResponse(
  data: unknown,
): EnergyAdaptationResult | null {
  if (
    !isRecord(data) ||
    data.operation !== 'energy_adaptation' ||
    !isRecord(data.result) ||
    typeof data.result.assistant_message !== 'string'
  ) {
    return null;
  }
  const raw = data.result.adaptation;
  if (raw === null) {
    return {
      assistant_message: data.result.assistant_message,
      adaptation: null,
    };
  }
  if (
    !isRecord(raw) ||
    (raw.level !== 'normal' &&
      raw.level !== 'action très légère' &&
      raw.level !== 'repos complet') ||
    typeof raw.workload_summary !== 'string' ||
    (raw.action_nature !== 'simple/mécanique' &&
      raw.action_nature !== 'exigeante' &&
      raw.action_nature !== 'repos') ||
    (raw.recommended_duration_minutes !== null &&
      (!Number.isInteger(raw.recommended_duration_minutes) ||
        (raw.recommended_duration_minutes as number) <= 0)) ||
    typeof raw.justification !== 'string'
  ) {
    return null;
  }
  return {
    assistant_message: data.result.assistant_message,
    adaptation: {
      level: raw.level,
      workload_summary: raw.workload_summary,
      action_nature: raw.action_nature,
      recommended_duration_minutes: raw.recommended_duration_minutes as
        | number
        | null,
      justification: raw.justification,
    },
  };
}

export async function requestEnergyAdaptation(
  client: RecommendationClient,
  context?: {
    todayCheckIn?: EnergyCheckIn | null;
    projects?: Project[];
    now?: Date;
  },
): Promise<EnergyAdaptationResult> {
  if (context && context.todayCheckIn === null) {
    return {
      assistant_message:
        'Aucun check-in enregistré aujourd’hui. Faites votre check-in pour adapter votre effort, ou travaillez librement.',
      adaptation: null,
    };
  }

  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/energy-adaptation',
        {
          body: { input: { local_date: toLocalDateString(context?.now) } },
        },
      );
      if (!response.error && response.data) {
        const parsed = parseEnergyAdaptationResponse(response.data);
        if (parsed) return parsed;
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('Impossible d’adapter la recommandation à votre énergie.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible d’adapter la recommandation à votre énergie.');
      }
    }
  }

  return computeFallbackEnergyAdaptation(
    context?.todayCheckIn ?? null,
    context?.projects ?? [],
  );
}

export async function loadTodayRestDay(
  client: RecommendationClient,
  localDate: string = toLocalDateString(),
): Promise<RestDayRecord | null> {
  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('rest_days')
        .select('id, rest_date, accepted_at')
        .eq('rest_date', localDate)
        .maybeSingle();

      if (!error) {
        return (data as RestDayRecord | null) ?? null;
      }
      if (!isMissingRelationError(error)) {
        throw new Error('Impossible de vérifier la journée de repos.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de vérifier la journée de repos.');
      }
    }
  }
  return restDayMemoryStore.get(localDate) ?? null;
}

export async function acceptRestDay(
  client: RecommendationClient,
  localDate: string = toLocalDateString(),
): Promise<RestDayRecord> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    throw new Error('Date de repos invalide.');
  }

  if (typeof client.from === 'function') {
    try {
      const existing = await loadTodayRestDay(client, localDate);
      if (existing) return existing;

      const { data, error } = await client
        .from('rest_days')
        .insert({ rest_date: localDate })
        .select('id, rest_date, accepted_at')
        .single();

      if (!error && data) {
        return data as RestDayRecord;
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible d’enregistrer la journée de repos.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible d’enregistrer la journée de repos.');
      }
    }
  }

  const existingLocal = restDayMemoryStore.get(localDate);
  if (existingLocal) return existingLocal;
  localRestCounter += 1;
  const record: RestDayRecord = {
    id: `local-rest-${localRestCounter}`,
    rest_date: localDate,
    accepted_at: new Date().toISOString(),
  };
  restDayMemoryStore.set(localDate, record);
  return record;
}
