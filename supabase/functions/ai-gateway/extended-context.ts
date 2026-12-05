export type ExtendedOperation =
  | "review_idea"
  | "reexamine_idea"
  | "timer_review"
  | "session_unblock"
  | "project_recommendation"
  | "energy_adaptation"
  | "deadline_proposal"
  | "rest_reschedule"
  | "roadmap_revision"
  | "project_reprise"
  | "project_closure_review"
  | "periodic_insights";

export type ExtendedContextResult =
  | {
    status: "ready";
    promptData: Record<string, unknown>;
    resolution?: Record<string, unknown>;
  }
  | {
    status: "empty";
    response: {
      operation: ExtendedOperation;
      result: Record<string, unknown>;
    };
  }
  | { status: "invalid_context" };

type ContextLoaderDependencies = {
  supabaseUrl: string;
  anonKey: string;
  fetch: typeof fetch;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toIsoDate(value: Date = new Date()): string {
  return value.toISOString().slice(0, 10);
}

export function createExtendedContextLoader({
  supabaseUrl,
  anonKey,
  fetch: fetchRequest,
}: ContextLoaderDependencies) {
  return async (
    operation: ExtendedOperation,
    token: string,
    input: Record<string, unknown>,
  ): Promise<ExtendedContextResult> => {
    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    };

    const query = async (
      table: string,
      filters: Record<string, string>,
      optional = false,
    ): Promise<unknown[]> => {
      const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
      for (const [key, value] of Object.entries(filters)) {
        url.searchParams.set(key, value);
      }
      const response = await fetchRequest(url, { headers });
      if (!response.ok) {
        if (optional && (response.status === 404 || response.status === 400)) {
          return [];
        }
        throw new Error("Context unavailable");
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error("Context unavailable");
      return data;
    };

    if (operation === "review_idea" || operation === "reexamine_idea") {
      const projectId = String(input.project_id);
      const ideaId = String(input.idea_id);
      const expectedStatus = operation === "review_idea"
        ? "En attente"
        : "Mise de côté";

      const [projects, ideas, steps] = await Promise.all([
        query("projects", {
          id: `eq.${projectId}`,
          status: "eq.Actif",
          select: "id,title,description",
          limit: "2",
        }),
        query("project_ideas", {
          id: `eq.${ideaId}`,
          project_id: `eq.${projectId}`,
          status: `eq.${expectedStatus}`,
          select: "id,content,status",
          limit: "2",
        }),
        query("project_steps", {
          project_id: `eq.${projectId}`,
          status: "neq.Terminée",
          select: "id,name,description,status",
          order: "position.asc",
        }),
      ]);

      if (
        projects.length !== 1 ||
        ideas.length !== 1 ||
        !isRecord(projects[0]) ||
        !isRecord(ideas[0]) ||
        typeof projects[0].title !== "string" ||
        typeof ideas[0].content !== "string"
      ) {
        return { status: "invalid_context" };
      }

      const stepIdByName: Record<string, string> = {};
      const openSteps = steps.filter(isRecord).map((step) => {
        const name = String(step.name ?? "").slice(0, 200);
        if (typeof step.id === "string" && name) {
          stepIdByName[name.toLowerCase()] = step.id;
        }
        return {
          name,
          description: String(step.description ?? "").slice(0, 400),
          status: String(step.status ?? "À venir"),
        };
      });

      return {
        status: "ready",
        promptData: {
          project_title: projects[0].title.slice(0, 200),
          project_description: String(projects[0].description ?? "").slice(
            0,
            800,
          ),
          idea_content: ideas[0].content.slice(0, 1_000),
          open_steps: openSteps,
        },
        resolution: { stepIdByName },
      };
    }

    if (operation === "timer_review") {
      const projectId = String(input.project_id);
      const actionId = String(input.action_id);
      const [projects, actions] = await Promise.all([
        query("projects", {
          id: `eq.${projectId}`,
          status: "eq.Actif",
          select: "id,title",
          limit: "2",
        }),
        query("project_actions", {
          id: `eq.${actionId}`,
          project_id: `eq.${projectId}`,
          status: "eq.Active",
          select: "id,title,description,completion_criteria",
          limit: "2",
        }),
      ]);

      if (
        projects.length !== 1 ||
        actions.length !== 1 ||
        !isRecord(projects[0]) ||
        !isRecord(actions[0]) ||
        typeof actions[0].title !== "string" ||
        typeof actions[0].completion_criteria !== "string"
      ) {
        return { status: "invalid_context" };
      }

      return {
        status: "ready",
        promptData: {
          project_title: String(projects[0].title ?? "").slice(0, 200),
          action_title: actions[0].title.slice(0, 200),
          action_description: String(actions[0].description ?? "").slice(
            0,
            600,
          ),
          completion_criteria: actions[0].completion_criteria.slice(0, 600),
          substeps: input.substeps,
          ...(typeof input.note === "string" ? { note: input.note } : {}),
        },
      };
    }

    if (operation === "session_unblock") {
      const projectId = String(input.project_id);
      const stepId = String(input.step_id);
      const [projects, steps, actions] = await Promise.all([
        query("projects", {
          id: `eq.${projectId}`,
          status: "eq.Actif",
          select: "id,title,description",
          limit: "2",
        }),
        query("project_steps", {
          id: `eq.${stepId}`,
          project_id: `eq.${projectId}`,
          status: "eq.En cours",
          select: "id,name,description",
          limit: "2",
        }),
        query("project_actions", {
          project_id: `eq.${projectId}`,
          status: "eq.Active",
          select: "id,title,description,completion_criteria,estimated_duration_minutes",
          limit: "2",
        }),
      ]);

      if (
        projects.length !== 1 ||
        steps.length !== 1 ||
        actions.length !== 1 ||
        !isRecord(projects[0]) ||
        !isRecord(steps[0]) ||
        !isRecord(actions[0])
      ) {
        return { status: "invalid_context" };
      }

      return {
        status: "ready",
        promptData: {
          project_title: String(projects[0].title ?? "").slice(0, 200),
          step_name: String(steps[0].name ?? "").slice(0, 200),
          action_title: String(actions[0].title ?? "").slice(0, 200),
          action_description: String(actions[0].description ?? "").slice(
            0,
            600,
          ),
          completion_criteria: String(actions[0].completion_criteria ?? "").slice(
            0,
            600,
          ),
          ...(Array.isArray(input.substeps)
            ? { substeps: input.substeps }
            : {}),
        },
      };
    }

    if (operation === "project_recommendation") {
      const localDate = typeof input.local_date === "string"
        ? input.local_date
        : toIsoDate();

      const [projects, checkIns, feedbackRows] = await Promise.all([
        query("projects", {
          status: "eq.Actif",
          select:
            "id,title,importance,deadline,last_activity_at,created_at,life_domain:life_domains(name)",
          order: "created_at.asc",
        }),
        query("energy_check_ins", {
          select: "energy,mental_states,created_at",
          order: "created_at.desc",
          limit: "5",
        }),
        query(
          "project_recommendation_feedback",
          {
            select: "recommended_project_id,feedback_type,reason,created_at",
            order: "created_at.desc",
            limit: "50",
          },
          true,
        ),
      ]);

      const activeProjects = projects.filter(
        (p): p is Record<string, unknown> =>
          isRecord(p) && typeof p.id === "string" && typeof p.title === "string",
      );

      if (activeProjects.length === 0) {
        return {
          status: "empty",
          response: {
            operation: "project_recommendation",
            result: {
              assistant_message:
                "Aucun projet actif pour le moment. Créez un projet quand vous êtes prêt.",
              recommendation: null,
            },
          },
        };
      }

      const todayCheckIn = checkIns.find(
        (ci) =>
          isRecord(ci) &&
          typeof ci.created_at === "string" &&
          ci.created_at.slice(0, 10) === localDate,
      );

      const nowMs = Date.now();
      const candidateMap: Record<
        number,
        { project_id: string; project_title: string; domain_name: string | null }
      > = {};

      const candidates = await Promise.all(
        activeProjects.map(async (project, idx) => {
          const projectId = String(project.id);
          const domainObj = isRecord(project.life_domain)
            ? project.life_domain
            : null;
          const domainName = domainObj && typeof domainObj.name === "string"
            ? domainObj.name
            : null;

          candidateMap[idx] = {
            project_id: projectId,
            project_title: String(project.title).slice(0, 200),
            domain_name: domainName,
          };

          const [steps, actions] = await Promise.all([
            query("project_steps", {
              project_id: `eq.${projectId}`,
              select: "status,weight",
            }),
            query("project_actions", {
              project_id: `eq.${projectId}`,
              select: "status,weight",
            }),
          ]);

          let totalWeight = 0;
          let doneWeight = 0;
          for (const item of [...steps, ...actions]) {
            if (!isRecord(item)) continue;
            if (item.status === "Refusée") continue;
            const w = typeof item.weight === "number" &&
                Number.isFinite(item.weight) &&
                item.weight > 0
              ? item.weight
              : 1;
            totalWeight += w;
            if (item.status === "Terminée") doneWeight += w;
          }
          const progressPercent = totalWeight > 0
            ? Math.round((100 * doneWeight) / totalWeight)
            : 0;

          const impRaw = typeof project.importance === "string"
            ? project.importance
            : "";
          const importance =
            impRaw === "Secondaire" ||
              impRaw === "Important" ||
              impRaw === "Prioritaire"
              ? impRaw
              : null;

          const activityIso = typeof project.last_activity_at === "string"
            ? project.last_activity_at
            : typeof project.created_at === "string"
            ? project.created_at
            : null;
          const daysSinceActivity = activityIso
            ? Math.max(
              0,
              Math.floor(
                (nowMs - new Date(activityIso).getTime()) /
                  (24 * 60 * 60 * 1000),
              ),
            )
            : null;

          const projectFeedback = feedbackRows.filter(
            (fb) =>
              isRecord(fb) && fb.recommended_project_id === projectId &&
              typeof fb.created_at === "string",
          );
          const recent24hRefusal = projectFeedback.some(
            (fb) =>
              nowMs - new Date(String((fb as Record<string, unknown>).created_at)).getTime() <
                24 * 60 * 60 * 1000,
          );
          const refusals14d = projectFeedback.filter(
            (fb) =>
              nowMs - new Date(String((fb as Record<string, unknown>).created_at)).getTime() <
                14 * 24 * 60 * 60 * 1000,
          ).length;

          return {
            candidate_index: idx,
            title: String(project.title).slice(0, 200),
            domain_name: domainName,
            importance,
            deadline: typeof project.deadline === "string"
              ? project.deadline
              : null,
            days_since_activity: daysSinceActivity,
            progress_percent: progressPercent,
            recent_24h_refusal: recent24hRefusal,
            refusals_14d: refusals14d,
          };
        }),
      );

      return {
        status: "ready",
        promptData: {
          local_date: localDate,
          today_check_in: isRecord(todayCheckIn)
            ? {
              energy: todayCheckIn.energy,
              mental_states: todayCheckIn.mental_states,
            }
            : null,
          candidates,
        },
        resolution: { candidateMap },
      };
    }

    if (operation === "energy_adaptation") {
      const localDate = typeof input.local_date === "string"
        ? input.local_date
        : toIsoDate();

      const [checkIns, projects] = await Promise.all([
        query("energy_check_ins", {
          select: "energy,mental_states,created_at",
          order: "created_at.desc",
          limit: "5",
        }),
        query("projects", {
          status: "eq.Actif",
          select: "title,importance,deadline",
          limit: "10",
        }),
      ]);

      const todayCheckIn = checkIns.find(
        (ci) =>
          isRecord(ci) &&
          typeof ci.created_at === "string" &&
          ci.created_at.slice(0, 10) === localDate,
      );

      if (!isRecord(todayCheckIn)) {
        return {
          status: "empty",
          response: {
            operation: "energy_adaptation",
            result: {
              assistant_message:
                "Aucun check-in enregistré aujourd’hui. Faites votre check-in pour adapter votre effort, ou travaillez librement.",
              adaptation: null,
            },
          },
        };
      }

      return {
        status: "ready",
        promptData: {
          today_check_in: {
            energy: todayCheckIn.energy,
            mental_states: todayCheckIn.mental_states,
          },
          active_projects: projects.filter(isRecord).map((p) => ({
            title: String(p.title ?? "").slice(0, 200),
            importance:
              p.importance === "Secondaire" ||
                p.importance === "Important" ||
                p.importance === "Prioritaire"
                ? p.importance
                : null,
            deadline: typeof p.deadline === "string" ? p.deadline : null,
          })),
        },
      };
    }

    if (operation === "deadline_proposal") {
      const projectId = String(input.project_id);
      const [projects, steps] = await Promise.all([
        query("projects", {
          id: `eq.${projectId}`,
          status: "eq.Actif",
          select: "id,title,description,type,deadline",
          limit: "2",
        }),
        query("project_steps", {
          project_id: `eq.${projectId}`,
          status: "neq.Terminée",
          select: "name,description,milestone_date,status",
          order: "position.asc",
        }),
      ]);

      if (projects.length !== 1 || !isRecord(projects[0])) {
        return { status: "invalid_context" };
      }

      return {
        status: "ready",
        promptData: {
          today: toIsoDate(),
          project_title: String(projects[0].title ?? "").slice(0, 200),
          project_type: String(projects[0].type ?? "À finalité"),
          current_deadline: projects[0].deadline ?? null,
          open_steps: steps.filter(isRecord).map((s) => ({
            step_name: String(s.name ?? "").slice(0, 200),
            description: String(s.description ?? "").slice(0, 400),
            current_milestone: s.milestone_date ?? null,
          })),
        },
      };
    }

    if (operation === "rest_reschedule") {
      const restDate = String(input.rest_date);
      const projects = await query("projects", {
        status: "eq.Actif",
        select: "id,title,deadline",
      });

      const datedItems: Array<{
        candidate_index: number;
        project_title: string;
        current_deadline: string | null;
        steps: Array<{
          step_index: number;
          step_name: string;
          current_milestone: string;
        }>;
      }> = [];
      const itemMap: Record<
        number,
        {
          project_id: string;
          project_title: string;
          current_deadline: string | null;
          stepMap: Record<
            number,
            {
              step_id: string;
              step_name: string;
              current_milestone: string | null;
            }
          >;
        }
      > = {};

      for (const proj of projects.filter(isRecord)) {
        const projectId = String(proj.id ?? "");
        if (!projectId) continue;
        const steps = await query("project_steps", {
          project_id: `eq.${projectId}`,
          status: "neq.Terminée",
          select: "id,name,milestone_date",
          order: "position.asc",
        });
        const datedSteps = steps.filter(
          (s): s is Record<string, unknown> =>
            isRecord(s) && typeof s.milestone_date === "string",
        );
        const projDeadline = typeof proj.deadline === "string"
          ? proj.deadline
          : null;
        if (!projDeadline && datedSteps.length === 0) continue;

        const cIdx = datedItems.length;
        const stepMap: Record<
          number,
          {
            step_id: string;
            step_name: string;
            current_milestone: string | null;
          }
        > = {};

        const mappedSteps = datedSteps.map((s, sIdx) => {
          const stepName = String(s.name ?? "").slice(0, 200);
          const currentMilestone = String(s.milestone_date);
          stepMap[sIdx] = {
            step_id: String(s.id),
            step_name: stepName,
            current_milestone: currentMilestone,
          };
          return {
            step_index: sIdx,
            step_name: stepName,
            current_milestone: currentMilestone,
          };
        });

        itemMap[cIdx] = {
          project_id: projectId,
          project_title: String(proj.title ?? "").slice(0, 200),
          current_deadline: projDeadline,
          stepMap,
        };

        datedItems.push({
          candidate_index: cIdx,
          project_title: String(proj.title ?? "").slice(0, 200),
          current_deadline: projDeadline,
          steps: mappedSteps,
        });
      }

      if (datedItems.length === 0) {
        return {
          status: "empty",
          response: {
            operation: "rest_reschedule",
            result: {
              assistant_message:
                "Aucune échéance ou jalon daté à ajuster après votre journée de repos.",
              changes: [],
            },
          },
        };
      }

      return {
        status: "ready",
        promptData: {
          rest_date: restDate,
          projects: datedItems,
        },
        resolution: { itemMap },
      };
    }

    if (operation === "roadmap_revision") {
      const projectId = String(input.project_id);
      const [projects, steps] = await Promise.all([
        query("projects", {
          id: `eq.${projectId}`,
          status: "eq.Actif",
          select: "id,title,description",
          limit: "2",
        }),
        query("project_steps", {
          project_id: `eq.${projectId}`,
          select: "id,name,description,milestone_date,status",
          order: "position.asc",
        }),
      ]);

      if (projects.length !== 1 || !isRecord(projects[0])) {
        return { status: "invalid_context" };
      }

      const completedSteps = steps.filter(
        (s) => isRecord(s) && s.status === "Terminée",
      );
      const editableSteps = steps.filter(
        (s) => isRecord(s) && s.status !== "Terminée",
      );

      return {
        status: "ready",
        promptData: {
          project_title: String(projects[0].title ?? "").slice(0, 200),
          project_description: String(projects[0].description ?? "").slice(
            0,
            800,
          ),
          completed_steps_count: completedSteps.length,
          remaining_steps: editableSteps.map((s) => ({
            name: String((s as Record<string, unknown>).name ?? "").slice(0, 200),
            description: String(
              (s as Record<string, unknown>).description ?? "",
            ).slice(0, 400),
            milestone_date: (s as Record<string, unknown>).milestone_date ?? null,
            status: (s as Record<string, unknown>).status,
          })),
        },
      };
    }

    if (operation === "project_reprise") {
      const projectId = String(input.project_id);
      const [projects, steps, actions] = await Promise.all([
        query("projects", {
          id: `eq.${projectId}`,
          status: "eq.Actif",
          select: "id,title,description,last_activity_at",
          limit: "2",
        }),
        query("project_steps", {
          project_id: `eq.${projectId}`,
          select: "name,description,status",
          order: "position.asc",
        }),
        query("project_actions", {
          project_id: `eq.${projectId}`,
          status: "eq.Active",
          select: "title,completion_criteria",
          limit: "1",
        }),
      ]);

      if (projects.length !== 1 || !isRecord(projects[0])) {
        return { status: "invalid_context" };
      }

      return {
        status: "ready",
        promptData: {
          project_title: String(projects[0].title ?? "").slice(0, 200),
          project_description: String(projects[0].description ?? "").slice(
            0,
            800,
          ),
          steps: steps.filter(isRecord).map((s) => ({
            name: String(s.name ?? "").slice(0, 200),
            status: s.status,
          })),
          active_action: isRecord(actions[0])
            ? { title: String(actions[0].title ?? "").slice(0, 200) }
            : null,
        },
      };
    }

    if (operation === "project_closure_review") {
      const projectId = String(input.project_id);
      const [projects, steps] = await Promise.all([
        query("projects", {
          id: `eq.${projectId}`,
          status: "eq.Actif",
          select: "id,title,description",
          limit: "2",
        }),
        query("project_steps", {
          project_id: `eq.${projectId}`,
          select: "name,status",
          order: "position.asc",
        }),
      ]);

      if (projects.length !== 1 || !isRecord(projects[0])) {
        return { status: "invalid_context" };
      }

      return {
        status: "ready",
        promptData: {
          project_title: String(projects[0].title ?? "").slice(0, 200),
          project_description: String(projects[0].description ?? "").slice(
            0,
            800,
          ),
          steps: steps.filter(isRecord).map((s) => ({
            name: String(s.name ?? "").slice(0, 200),
            status: s.status,
          })),
        },
      };
    }

    // periodic_insights
    const [projects, completedActions, checkIns] = await Promise.all([
      query("projects", { select: "status" }),
      query("project_actions", {
        status: "eq.Terminée",
        select: "completed_at",
        order: "completed_at.desc",
        limit: "50",
      }),
      query("energy_check_ins", {
        select: "energy,mental_states,created_at",
        order: "created_at.desc",
        limit: "30",
      }),
    ]);

    if (completedActions.length === 0 && checkIns.length === 0) {
      return {
        status: "empty",
        response: {
          operation: "periodic_insights",
          result: {
            assistant_message:
              "Votre historique débute tout juste : dès que vous aurez enregistré quelques check-ins ou validé des actions à 80 %, une synthèse bienveillante apparaîtra ici.",
            trends: [],
            facilitators: [],
            blockers: [],
            gentle_suggestions: [],
          },
        },
      };
    }

    return {
      status: "ready",
      promptData: {
        active_projects_count: projects.filter(
          (p) => isRecord(p) && p.status === "Actif",
        ).length,
        completed_projects_count: projects.filter(
          (p) => isRecord(p) && p.status === "Terminé",
        ).length,
        completed_actions_count: completedActions.length,
        check_ins_count: checkIns.length,
        recent_check_ins: checkIns.slice(0, 10).filter(isRecord).map((ci) => ({
          energy: ci.energy,
          mental_states: ci.mental_states,
        })),
      },
    };
  };
}
