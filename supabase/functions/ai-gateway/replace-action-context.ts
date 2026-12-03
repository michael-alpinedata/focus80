import type {
  ReplaceActionContext,
  ReplaceActionContextResult,
} from "./logic.ts";

type ContextLoaderDependencies = {
  supabaseUrl: string;
  anonKey: string;
  fetch: typeof fetch;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createReplacementContextLoader({
  supabaseUrl,
  anonKey,
  fetch: fetchRequest,
}: ContextLoaderDependencies) {
  return async (
    token: string,
    projectId: string,
    stepId: string,
  ): Promise<ReplaceActionContextResult> => {
    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    };
    const query = async (table: string, filters: Record<string, string>) => {
      const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
      for (const [key, value] of Object.entries(filters)) {
        url.searchParams.set(key, value);
      }
      const response = await fetchRequest(url, { headers });
      if (!response.ok) throw new Error("Project context unavailable");
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error("Project context unavailable");
      return data;
    };

    const activeActions = await query("project_actions", {
      project_id: `eq.${projectId}`,
      status: "eq.Active",
      select: "id",
      limit: "1",
    });
    if (activeActions.length > 0) return { status: "active_action_exists" };

    const [projects, steps] = await Promise.all([
      query("projects", {
        id: `eq.${projectId}`,
        status: "eq.Actif",
        select: "id,title,description",
        limit: "2",
      }),
      query("project_steps", {
        project_id: `eq.${projectId}`,
        status: "eq.En cours",
        select: "id,project_id,name,description",
        limit: "2",
      }),
    ]);
    if (
      projects.length !== 1 ||
      steps.length !== 1 ||
      !isRecord(projects[0]) ||
      !isRecord(steps[0]) ||
      projects[0].id !== projectId ||
      steps[0].id !== stepId ||
      steps[0].project_id !== projectId ||
      typeof projects[0].title !== "string" ||
      typeof projects[0].description !== "string" ||
      typeof steps[0].name !== "string" ||
      typeof steps[0].description !== "string"
    ) {
      return { status: "invalid_context" };
    }

    const refusals = await query("project_actions", {
      project_id: `eq.${projectId}`,
      status: "eq.Refusée",
      select: "title,description,completion_criteria,rejection_reason",
      order: "created_at.desc",
      limit: "4",
    });
    if (refusals.length === 0) return { status: "invalid_context" };
    const boundedRefusals = [];
    for (const refusal of refusals.slice(0, 4)) {
      if (
        !isRecord(refusal) ||
        typeof refusal.title !== "string" ||
        typeof refusal.description !== "string" ||
        typeof refusal.completion_criteria !== "string" ||
        (refusal.rejection_reason !== null &&
          typeof refusal.rejection_reason !== "string")
      ) {
        return { status: "invalid_context" };
      }
      boundedRefusals.push({
        title: refusal.title.slice(0, 200),
        description: refusal.description.slice(0, 800),
        completion_criteria: refusal.completion_criteria.slice(0, 800),
        rejection_reason: refusal.rejection_reason === null
          ? null
          : refusal.rejection_reason.slice(0, 500),
      });
    }

    const context: ReplaceActionContext = {
      project_title: projects[0].title.slice(0, 300),
      project_description: projects[0].description.slice(0, 1_200),
      step_name: steps[0].name.slice(0, 300),
      step_description: steps[0].description.slice(0, 1_200),
      refusals: boundedRefusals,
    };
    return { status: "ready", context };
  };
}
