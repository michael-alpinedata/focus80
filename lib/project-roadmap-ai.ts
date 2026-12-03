import type { SupabaseClient } from '@supabase/supabase-js';

export type RoadmapMessage = { role: 'user' | 'assistant'; content: string };
export type RoadmapProposalStep = {
  name: string;
  description: string;
  milestone_date: string | null;
};
export type RoadmapProposalResult = {
  assistant_message: string;
  proposal: { steps: RoadmapProposalStep[] } | null;
};

type RoadmapClient = Pick<SupabaseClient, 'functions'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

function isValidDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day);
}

function parseResult(value: unknown): RoadmapProposalResult | null {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['operation', 'result']) ||
    value.operation !== 'roadmap_proposal' ||
    !isRecord(value.result) ||
    !hasOnlyKeys(value.result, ['assistant_message', 'proposal']) ||
    typeof value.result.assistant_message !== 'string' ||
    !value.result.assistant_message.trim()
  ) {
    return null;
  }
  if (value.result.proposal === null) {
    return {
      assistant_message: value.result.assistant_message,
      proposal: null,
    };
  }
  const proposal = value.result.proposal;
  if (
    !isRecord(proposal) ||
    !hasOnlyKeys(proposal, ['steps']) ||
    !Array.isArray(proposal.steps)
  ) {
    return null;
  }
  const steps: RoadmapProposalStep[] = [];
  for (const step of proposal.steps) {
    if (
      !isRecord(step) ||
      !hasOnlyKeys(step, ['name', 'description', 'milestone_date']) ||
      typeof step.name !== 'string' ||
      !step.name.trim() ||
      typeof step.description !== 'string' ||
      (step.milestone_date !== null &&
        (typeof step.milestone_date !== 'string' ||
          !isValidDate(step.milestone_date)))
    ) {
      return null;
    }
    steps.push({
      name: step.name,
      description: step.description,
      milestone_date: step.milestone_date,
    });
  }
  return {
    assistant_message: value.result.assistant_message,
    proposal: { steps },
  };
}

function validateHistory(history: RoadmapMessage[]): RoadmapMessage[] {
  if (!Array.isArray(history)) {
    throw new Error('La conversation est trop longue. Recommencez.');
  }
  const priorMessages = history.slice(-8).map(item => {
    if (
      !isRecord(item) ||
      (item.role !== 'user' && item.role !== 'assistant') ||
      typeof item.content !== 'string'
    ) {
      throw new Error('La conversation est trop longue. Recommencez.');
    }
    return { role: item.role, content: item.content };
  });
  if (priorMessages.some(
    item =>
      (item.role !== 'user' && item.role !== 'assistant') ||
      !item.content.trim() ||
      item.content.length > 1_200,
  )) {
    throw new Error('La conversation est trop longue. Recommencez.');
  }
  while (
    priorMessages.length > 0 &&
    priorMessages.reduce((size, item) => size + item.content.length, 0) > 5_000
  ) {
    priorMessages.shift();
  }
  return priorMessages;
}

export async function requestRoadmapProposal(
  client: RoadmapClient,
  projectId: string,
  message: string,
  history: RoadmapMessage[] = [],
): Promise<RoadmapProposalResult> {
  const trimmedMessage = message.trim();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(projectId) ||
    !trimmedMessage ||
    trimmedMessage.length > 4_000
  ) {
    throw new Error('Saisissez une demande de 1 à 4 000 caractères.');
  }
  const priorMessages = validateHistory(history);

  let response: Awaited<ReturnType<RoadmapClient['functions']['invoke']>>;
  try {
    response = await client.functions.invoke('ai-gateway/roadmap-proposal', {
      body: {
        input: {
          project_id: projectId,
          message: trimmedMessage,
          history: priorMessages,
        },
      },
    });
  } catch {
    throw new Error('Impossible de proposer un parcours pour le moment.');
  }
  if (response.error) {
    throw new Error('Impossible de proposer un parcours pour le moment.');
  }
  const result = parseResult(response.data);
  if (!result) {
    throw new Error('La réponse de l’assistant est indisponible. Réessayez.');
  }
  return result;
}
