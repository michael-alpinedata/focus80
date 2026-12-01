import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProjectImportance, ProjectType } from './projects';

export type IntakeMessage = { role: 'user' | 'assistant'; content: string };
export type ProjectProposal = {
  title: string | null;
  description: string | null;
  type: ProjectType | null;
  importance: ProjectImportance | null;
  importance_justification: string | null;
  deadline: string | null;
};
export type ProjectIntakeResult = {
  assistant_message: string;
  proposal: ProjectProposal | null;
};

type IntakeClient = Pick<SupabaseClient, 'functions'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseResult(value: unknown): ProjectIntakeResult | null {
  if (
    !isRecord(value) ||
    value.operation !== 'project_intake' ||
    !isRecord(value.result) ||
    typeof value.result.assistant_message !== 'string' ||
    !value.result.assistant_message.trim()
  ) {
    return null;
  }
  const { proposal } = value.result;
  if (proposal === null) {
    return { assistant_message: value.result.assistant_message, proposal: null };
  }
  if (
    !isRecord(proposal) ||
    (proposal.title !== null && typeof proposal.title !== 'string') ||
    (proposal.description !== null && typeof proposal.description !== 'string') ||
    (proposal.type !== null && proposal.type !== 'À finalité' && proposal.type !== 'Continu') ||
    (proposal.importance !== null &&
      proposal.importance !== 'Secondaire' &&
      proposal.importance !== 'Important' &&
      proposal.importance !== 'Prioritaire') ||
    (proposal.importance_justification !== null &&
      typeof proposal.importance_justification !== 'string') ||
    (proposal.deadline !== null && typeof proposal.deadline !== 'string')
  ) {
    return null;
  }
  return {
    assistant_message: value.result.assistant_message,
    proposal: {
      title: proposal.title as string | null,
      description: proposal.description as string | null,
      type: proposal.type as ProjectType | null,
      importance: proposal.importance as ProjectImportance | null,
      importance_justification: proposal.importance_justification as string | null,
      deadline: proposal.deadline as string | null,
    },
  };
}

export async function requestProjectIntake(
  client: IntakeClient,
  message: string,
  history: IntakeMessage[] = [],
): Promise<ProjectIntakeResult> {
  const trimmedMessage = message.trim();
  if (!trimmedMessage || trimmedMessage.length > 4_000) {
    throw new Error('Saisissez une réponse de 1 à 4 000 caractères.');
  }
  const priorMessages = history.slice(-8);
  if (priorMessages.some(
    (item) =>
      !item.content.trim() ||
      item.content.length > 1_200 ||
      (item.role !== 'user' && item.role !== 'assistant'),
  )) {
    throw new Error('La conversation est trop longue. Recommencez la description.');
  }
  while (
    priorMessages.length > 0 &&
    priorMessages.reduce((size, item) => size + item.content.length, 0) > 5_000
  ) {
    priorMessages.shift();
  }

  let response: Awaited<ReturnType<IntakeClient['functions']['invoke']>>;
  try {
    response = await client.functions.invoke('ai-gateway', {
      body: {
        operation: 'project_intake',
        input: { message: trimmedMessage, history: priorMessages },
      },
    });
  } catch {
    throw new Error('Impossible de continuer le guidage pour le moment.');
  }
  if (response.error) {
    throw new Error('Impossible de continuer le guidage pour le moment.');
  }
  const result = parseResult(response.data);
  if (!result) {
    throw new Error('La réponse de l’assistant est indisponible. Réessayez.');
  }
  return result;
}
