import type {
  NextActionContextResult,
} from "./logic.ts";

type ContextLoaderDependencies = {
  supabaseUrl: string;
  anonKey: string;
  fetch: typeof fetch;
};

type ProjectRow = {
  id: string;
  title: string;
  description: string;
};

type StepRow = {
  id: string;
  project_id: string;
  name: string;
  description: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createNextActionContextLoader({
  supabaseUrl,
  anonKey,
  fetch: fetchRequest,
}: ContextLoaderDependencies) {
  return async (
    token: string,
    projectId: string,
    stepId: string,
  ): Promise<NextActionContextResult> => {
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
      !isRecord(steps[0]) ||
      steps[0].id !== stepId
    ) {
      return { status: "invalid_context" };
    }

    const project = projects[0] as unknown;
    const step = steps[0] as unknown;
    if (
      !isRecord(project) ||
      project.id !== projectId ||
      typeof project.title !== "string" ||
      typeof project.description !== "string" ||
      !isRecord(step) ||
      step.id !== stepId ||
      step.project_id !== projectId ||
      typeof step.name !== "string" ||
      typeof step.description !== "string"
    ) {
      return { status: "invalid_context" };
    }

    const projectRow = project as ProjectRow;
    const stepRow = step as StepRow;
    return {
      status: "ready",
      context: {
        project_title: projectRow.title.slice(0, 300),
        project_description: projectRow.description.slice(0, 1_200),
        step_name: stepRow.name.slice(0, 300),
        step_description: stepRow.description.slice(0, 1_200),
      },
    };
  };
}
