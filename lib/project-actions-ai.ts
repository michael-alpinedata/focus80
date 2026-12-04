import type { SupabaseClient } from '@supabase/supabase-js';

export type NextActionMessage = { role: 'user' | 'assistant'; content: string };
export type NextActionProposal = {
  title: string;
  description: string;
  completion_criteria: string;
  estimated_duration_minutes?: number;
};
export type NextActionProposalResult = {
  assistant_message: string;
  proposal: NextActionProposal | null;
};
export type DecomposeActionProposalResult = {
  assistant_message: string;
  proposal: {
    actions: NextActionProposal[];
  } | null;
};

type NextActionClient = Pick<SupabaseClient, 'functions'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    .test(value);
}

function validateHistory(history: NextActionMessage[]): NextActionMessage[] {
  if (!Array.isArray(history) || history.length > 8) {
    throw new Error('La conversation est trop longue. Recommencez.');
  }
  const validated = history.map(item => {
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
  if (validated.reduce((total, item) => total + item.content.length, 0) > 5_000) {
    throw new Error('La conversation est trop longue. Recommencez.');
  }
  return validated;
}

function parseActionProposal(proposal: unknown): NextActionProposal | null {
  if (
    !isRecord(proposal) ||
    !hasOnlyKeys(proposal, [
      'title',
      'description',
      'completion_criteria',
      'estimated_duration_minutes',
    ]) ||
    typeof proposal.title !== 'string' ||
    !proposal.title.trim() ||
    typeof proposal.description !== 'string' ||
    typeof proposal.completion_criteria !== 'string' ||
    !proposal.completion_criteria.trim() ||
    (proposal.estimated_duration_minutes !== undefined &&
      (!Number.isSafeInteger(proposal.estimated_duration_minutes) ||
        (proposal.estimated_duration_minutes as number) <= 0))
  ) {
    return null;
  }
  return {
    title: proposal.title,
    description: proposal.description,
    completion_criteria: proposal.completion_criteria,
    ...(proposal.estimated_duration_minutes !== undefined
      ? { estimated_duration_minutes: proposal.estimated_duration_minutes as number }
      : {}),
  };
}

function validateActionInput(action: unknown): NextActionProposal | null {
  const parsed = parseActionProposal(action);
  if (
    !parsed ||
    parsed.title.length > 300 ||
    parsed.description.length > 1_200 ||
    parsed.completion_criteria.length > 1_200
  ) {
    return null;
  }
  return parsed;
}

function parseEnvelope(
  value: unknown,
  operation: 'next_action' | 'replace_action' | 'decompose_action',
): { assistant_message: string; proposal: unknown } | null {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['operation', 'result']) ||
    value.operation !== operation ||
    !isRecord(value.result) ||
    !hasOnlyKeys(value.result, ['assistant_message', 'proposal']) ||
    typeof value.result.assistant_message !== 'string' ||
    !value.result.assistant_message.trim()
  ) {
    return null;
  }
  return {
    assistant_message: value.result.assistant_message,
    proposal: value.result.proposal,
  };
}

function parseResult(
  value: unknown,
  operation: 'next_action' | 'replace_action',
): NextActionProposalResult | null {
  const envelope = parseEnvelope(value, operation);
  if (!envelope) return null;
  if (envelope.proposal === null) {
    return {
      assistant_message: envelope.assistant_message,
      proposal: null,
    };
  }
  const proposal = parseActionProposal(envelope.proposal);
  if (!proposal) return null;
  return {
    assistant_message: envelope.assistant_message,
    proposal,
  };
}

function parseDecomposeResult(
  value: unknown,
): DecomposeActionProposalResult | null {
  const envelope = parseEnvelope(value, 'decompose_action');
  if (!envelope) return null;
  if (envelope.proposal === null) {
    return {
      assistant_message: envelope.assistant_message,
      proposal: null,
    };
  }
  if (
    !isRecord(envelope.proposal) ||
    !hasOnlyKeys(envelope.proposal, ['actions']) ||
    !Array.isArray(envelope.proposal.actions) ||
    envelope.proposal.actions.length < 2 ||
    envelope.proposal.actions.length > 4
  ) {
    return null;
  }
  const actions: NextActionProposal[] = [];
  for (const item of envelope.proposal.actions) {
    const parsed = parseActionProposal(item);
    if (!parsed) return null;
    actions.push(parsed);
  }
  return {
    assistant_message: envelope.assistant_message,
    proposal: { actions },
  };
}

export async function requestNextActionProposal(
  client: NextActionClient,
  projectId: string,
  stepId: string,
  message?: string,
  history?: NextActionMessage[],
): Promise<NextActionProposalResult> {
  if (
    !isUuid(projectId) ||
    !isUuid(stepId) ||
    (message !== undefined &&
      (typeof message !== 'string' || message.length > 4_000))
  ) {
    throw new Error('La demande de prochaine action est invalide.');
  }
  const input: {
    project_id: string;
    step_id: string;
    message?: string;
    history?: NextActionMessage[];
  } = {
    project_id: projectId,
    step_id: stepId,
  };
  if (message !== undefined) input.message = message;
  if (history !== undefined) input.history = validateHistory(history);

  let response: Awaited<ReturnType<NextActionClient['functions']['invoke']>>;
  try {
    response = await client.functions.invoke('ai-gateway/next-action', {
      body: { input },
    });
  } catch {
    throw new Error('Impossible de proposer la prochaine action.');
  }
  if (response.error) {
    throw new Error('Impossible de proposer la prochaine action.');
  }
  const result = parseResult(response.data, 'next_action');
  if (!result) {
    throw new Error('La réponse de l’assistant est indisponible. Réessayez.');
  }
  return result;
}

export async function requestReplacementActionProposal(
  client: NextActionClient,
  projectId: string,
  stepId: string,
): Promise<NextActionProposalResult> {
  if (!isUuid(projectId) || !isUuid(stepId)) {
    throw new Error('La demande de remplacement est invalide.');
  }

  let response: Awaited<ReturnType<NextActionClient['functions']['invoke']>>;
  try {
    response = await client.functions.invoke('ai-gateway/replace-action', {
      body: { input: { project_id: projectId, step_id: stepId } },
    });
  } catch {
    throw new Error('Impossible de proposer une action de remplacement.');
  }
  if (response.error) {
    throw new Error('Impossible de proposer une action de remplacement.');
  }
  const result = parseResult(response.data, 'replace_action');
  if (!result) {
    throw new Error('La réponse de remplacement est indisponible. Réessayez.');
  }
  return result;
}

export async function requestDecomposeActionProposal(
  client: NextActionClient,
  projectId: string,
  stepId: string,
  action: NextActionProposal,
  message?: string,
): Promise<DecomposeActionProposalResult> {
  const validAction = validateActionInput(action);
  if (
    !isUuid(projectId) ||
    !isUuid(stepId) ||
    !validAction ||
    (message !== undefined &&
      (typeof message !== 'string' || message.length > 4_000))
  ) {
    throw new Error('La demande de décomposition est invalide.');
  }
  const input: {
    project_id: string;
    step_id: string;
    action: NextActionProposal;
    message?: string;
  } = {
    project_id: projectId,
    step_id: stepId,
    action: validAction,
  };
  if (message !== undefined) input.message = message;

  let response: Awaited<ReturnType<NextActionClient['functions']['invoke']>>;
  try {
    response = await client.functions.invoke('ai-gateway/decompose-action', {
      body: { input },
    });
  } catch {
    throw new Error('Impossible de décomposer cette action.');
  }
  if (response.error) {
    throw new Error('Impossible de décomposer cette action.');
  }
  const result = parseDecomposeResult(response.data);
  if (!result) {
    throw new Error('La réponse de décomposition est indisponible. Réessayez.');
  }
  return result;
}
