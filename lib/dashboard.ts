import type { SupabaseClient } from '@supabase/supabase-js';
import { loadEnergyCheckIns, type EnergyCheckIn } from './energy-check-ins';
import { loadCombinedProjectProgress } from './project-progress';
import { toLocalDateString } from './project-recommendation';
import { loadProjects, type Project } from './projects';

export interface DashboardProjectProgress {
  projectId: string;
  title: string;
  status: 'Actif' | 'Terminé';
  domainName: string;
  progressPercent: number;
}

export interface CompletedActionSummary {
  id: string;
  projectId: string;
  title: string;
  completedAt: string;
}

export interface DashboardMetrics {
  projects: DashboardProjectProgress[];
  completedActionsCount: number;
  recentCompletedActions: CompletedActionSummary[];
  checkInsCount: number;
  activeDaysLast14: number;
  hasHistory: boolean;
}

export interface PeriodicInsightsResult {
  assistant_message: string;
  trends: string[];
  facilitators: string[];
  blockers: string[];
  gentle_suggestions: string[];
}

export type DashboardClient = Pick<
  Partial<SupabaseClient>,
  'from' | 'rpc' | 'functions'
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

export async function loadDashboardMetrics(
  client: DashboardClient,
  now: Date = new Date(),
): Promise<DashboardMetrics> {
  const [projects, checkIns, completedRes] = await Promise.all([
    typeof client.from === 'function'
      ? loadProjects(client as Pick<SupabaseClient, 'from'>)
      : Promise.resolve([] as Project[]),
    typeof client.from === 'function'
      ? loadEnergyCheckIns(client as Pick<SupabaseClient, 'from'>)
      : Promise.resolve([] as EnergyCheckIn[]),
    typeof client.from === 'function'
      ? client
          .from('project_actions')
          .select('id, project_id, title, completed_at')
          .eq('status', 'Terminée')
          .order('completed_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (completedRes.error) {
    throw new Error('Impossible de charger les actions terminées.');
  }

  const projectProgresses: DashboardProjectProgress[] = await Promise.all(
    projects.map(async (project) => ({
      projectId: project.id,
      title: project.title,
      status: project.status,
      domainName: project.life_domain?.name ?? 'Autre',
      progressPercent: Math.round(
        await loadCombinedProjectProgress(client, project.id).catch(() => 0),
      ),
    })),
  );

  const completedRows = Array.isArray(completedRes.data)
    ? (completedRes.data as Array<{
        id: string;
        project_id: string;
        title: string;
        completed_at: string | null;
      }>)
    : [];

  const recentCompletedActions: CompletedActionSummary[] = completedRows.map(
    (row) => ({
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      completedAt: row.completed_at ?? '',
    }),
  );

  const cutoffMs = now.getTime() - 14 * 24 * 60 * 60 * 1000;
  const activeDaySet = new Set<string>();
  for (const ci of checkIns) {
    const ts = new Date(ci.created_at).getTime();
    if (ts >= cutoffMs) activeDaySet.add(toLocalDateString(new Date(ts)));
  }
  for (const act of recentCompletedActions) {
    if (!act.completedAt) continue;
    const ts = new Date(act.completedAt).getTime();
    if (ts >= cutoffMs) activeDaySet.add(toLocalDateString(new Date(ts)));
  }

  const hasHistory =
    projects.length > 0 &&
    (recentCompletedActions.length > 0 || checkIns.length > 0);

  return {
    projects: projectProgresses,
    completedActionsCount: recentCompletedActions.length,
    recentCompletedActions,
    checkInsCount: checkIns.length,
    activeDaysLast14: activeDaySet.size,
    hasHistory,
  };
}

export async function requestPeriodicInsights(
  client: DashboardClient,
  metrics: DashboardMetrics,
): Promise<PeriodicInsightsResult> {
  if (!metrics.hasHistory) {
    return {
      assistant_message:
        'Votre historique débute tout juste : dès que vous aurez enregistré quelques check-ins ou validé des actions à 80 %, une synthèse bienveillante apparaîtra ici.',
      trends: [],
      facilitators: [],
      blockers: [],
      gentle_suggestions: [],
    };
  }

  if (typeof client.functions?.invoke === 'function') {
    try {
      const response = await client.functions.invoke(
        'ai-gateway/periodic-insights',
        {
          body: { input: {} },
        },
      );
      if (!response.error && isRecord(response.data)) {
        const res = response.data.result;
        if (
          response.data.operation === 'periodic_insights' &&
          isRecord(res) &&
          typeof res.assistant_message === 'string'
        ) {
          return {
            assistant_message: res.assistant_message,
            trends: Array.isArray(res.trends) ? (res.trends as string[]) : [],
            facilitators: Array.isArray(res.facilitators)
              ? (res.facilitators as string[])
              : [],
            blockers: Array.isArray(res.blockers)
              ? (res.blockers as string[])
              : [],
            gentle_suggestions: Array.isArray(res.gentle_suggestions)
              ? (res.gentle_suggestions as string[])
              : [],
          };
        }
      }
      if (response.error && !isMissingRouteError(response.error)) {
        throw new Error('La synthèse périodique est indisponible pour le moment.');
      }
    } catch (error) {
      if (!isMissingRouteError(error)) {
        throw error instanceof Error
          ? error
          : new Error('La synthèse périodique est indisponible pour le moment.');
      }
    }
  }

  return {
    assistant_message: `Vous avez déjà validé ${metrics.completedActionsCount} action(s) (y compris à 80 %) et pris soin de votre rythme sur ${metrics.activeDaysLast14} jour(s) ces deux dernières semaines.`,
    trends: [
      `${metrics.completedActionsCount} action(s) achevée(s) sans pression de perfection.`,
      `Présence régulière sur ${metrics.activeDaysLast14} jour(s) récents.`,
    ],
    facilitators: ['Découpage en petites actions avec critère 80 %.'],
    blockers: [],
    gentle_suggestions: [
      'Continuez à adapter la durée des sessions selon votre énergie du jour.',
    ],
  };
}
