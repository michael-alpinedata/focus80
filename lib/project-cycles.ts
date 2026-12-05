import type { SupabaseClient } from '@supabase/supabase-js';

export type CycleStatus = 'Actif' | 'Terminé';

export interface ProjectCycle {
  id: string;
  project_id: string;
  title: string;
  cycle_number: number;
  target_date: string | null;
  status: CycleStatus;
  closed_at: string | null;
  created_at: string;
}

export type ProjectCyclesClient = Pick<Partial<SupabaseClient>, 'from'>;

const cycleMemoryStore = new Map<string, ProjectCycle[]>();
let localCycleCounter = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function clearProjectCyclesStore(): void {
  cycleMemoryStore.clear();
  localCycleCounter = 0;
}

export async function loadProjectCycles(
  client: ProjectCyclesClient,
  projectId: string,
): Promise<ProjectCycle[]> {
  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('project_cycles')
        .select(
          'id, project_id, title, cycle_number, target_date, status, closed_at, created_at',
        )
        .eq('project_id', projectId)
        .order('cycle_number', { ascending: true });

      if (!error && Array.isArray(data)) {
        return data as ProjectCycle[];
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de charger les cycles du projet.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de charger les cycles du projet.');
      }
    }
  }

  return [...(cycleMemoryStore.get(projectId) ?? [])];
}

export async function createProjectCycle(
  client: ProjectCyclesClient,
  projectId: string,
  input: { title: string; targetDate?: string | null },
): Promise<ProjectCycle> {
  const title = input.title.trim();
  if (!title) {
    throw new Error('Le titre du cycle est requis.');
  }
  const targetDate = input.targetDate?.trim() || null;
  if (targetDate && !isValidDate(targetDate)) {
    throw new Error('La date cible doit être au format AAAA-MM-JJ.');
  }

  const existing = await loadProjectCycles(client, projectId);
  const nextNumber =
    existing.reduce((max, item) => Math.max(max, item.cycle_number), 0) + 1;

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('project_cycles')
        .insert({
          project_id: projectId,
          title,
          cycle_number: nextNumber,
          target_date: targetDate,
          status: 'Actif',
          closed_at: null,
        })
        .select(
          'id, project_id, title, cycle_number, target_date, status, closed_at, created_at',
        )
        .single();

      if (!error && data) {
        return data as ProjectCycle;
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de créer ce cycle.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de créer ce cycle.');
      }
    }
  }

  localCycleCounter += 1;
  const cycle: ProjectCycle = {
    id: `local-cycle-${localCycleCounter}`,
    project_id: projectId,
    title,
    cycle_number: nextNumber,
    target_date: targetDate,
    status: 'Actif',
    closed_at: null,
    created_at: new Date().toISOString(),
  };
  cycleMemoryStore.set(projectId, [...existing, cycle]);
  return cycle;
}

export async function closeProjectCycle(
  client: ProjectCyclesClient,
  projectId: string,
  cycleId: string,
): Promise<ProjectCycle> {
  const closedAt = new Date().toISOString();

  if (typeof client.from === 'function') {
    try {
      const { data, error } = await client
        .from('project_cycles')
        .update({ status: 'Terminé', closed_at: closedAt })
        .eq('id', cycleId)
        .eq('project_id', projectId)
        .select(
          'id, project_id, title, cycle_number, target_date, status, closed_at, created_at',
        )
        .single();

      if (!error && data) {
        return data as ProjectCycle;
      }
      if (error && !isMissingRelationError(error)) {
        throw new Error('Impossible de clôturer ce cycle.');
      }
    } catch (error) {
      if (!isMissingRelationError(error)) {
        throw error instanceof Error
          ? error
          : new Error('Impossible de clôturer ce cycle.');
      }
    }
  }

  const list = cycleMemoryStore.get(projectId) ?? [];
  const index = list.findIndex((item) => item.id === cycleId);
  if (index === -1) {
    throw new Error('Cycle introuvable.');
  }
  const updated: ProjectCycle = {
    ...list[index],
    status: 'Terminé',
    closed_at: closedAt,
  };
  const next = [...list];
  next[index] = updated;
  cycleMemoryStore.set(projectId, next);
  return updated;
}
