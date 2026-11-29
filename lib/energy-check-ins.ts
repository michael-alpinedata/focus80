import type { SupabaseClient } from '@supabase/supabase-js';

export const MENTAL_STATES = [
  'Serein',
  'Motivé',
  'Stressé',
  'Dispersé',
  'Découragé',
] as const;

export type MentalState = (typeof MENTAL_STATES)[number];

export interface EnergyCheckIn {
  id: string;
  energy: number;
  mental_states: MentalState[];
  created_at: string;
}

export interface EnergyCheckInInput {
  energy: number;
  mental_states: MentalState[];
}

type CheckInClient = Pick<SupabaseClient, 'from'>;

const ENERGY_ERROR = 'Choisissez une énergie entière entre 1 et 5.';
const MENTAL_STATES_ERROR = 'Choisissez au moins un état mental valide.';
const SAVE_ERROR = 'Impossible d’enregistrer ce check-in. Réessayez.';
const LOAD_ERROR =
  'Impossible de charger vos check-ins. Vérifiez votre connexion puis réessayez.';

export function validateEnergyCheckIn(
  input: EnergyCheckInInput,
): string | null {
  if (
    !Number.isInteger(input.energy) ||
    input.energy < 1 ||
    input.energy > 5
  ) {
    return ENERGY_ERROR;
  }

  if (
    !Array.isArray(input.mental_states) ||
    input.mental_states.length === 0 ||
    input.mental_states.some(
      (state) => !MENTAL_STATES.includes(state as MentalState),
    )
  ) {
    return MENTAL_STATES_ERROR;
  }

  return null;
}

export async function loadEnergyCheckIns(
  client: CheckInClient,
): Promise<EnergyCheckIn[]> {
  try {
    const { data, error } = await client
      .from('energy_check_ins')
      .select('id, energy, mental_states, created_at')
      .order('created_at', { ascending: false });

    if (error || !data) {
      throw error ?? new Error('Energy check-ins are unavailable');
    }

    return data as EnergyCheckIn[];
  } catch {
    throw new Error(LOAD_ERROR);
  }
}

export async function saveEnergyCheckIn(
  client: CheckInClient,
  input: EnergyCheckInInput,
  id?: string,
): Promise<EnergyCheckIn> {
  const validationError = validateEnergyCheckIn(input);
  if (validationError) {
    throw new Error(validationError);
  }

  try {
    const query = client.from('energy_check_ins');
    const { data, error } = await (id
      ? query
          .update({
            energy: input.energy,
            mental_states: input.mental_states,
          })
          .eq('id', id)
          .select('id, energy, mental_states, created_at')
          .single()
      : query
          .insert({
            energy: input.energy,
            mental_states: input.mental_states,
          })
          .select('id, energy, mental_states, created_at')
          .single());

    if (error || !data) {
      throw error ?? new Error('Energy check-in is unavailable');
    }

    return data as EnergyCheckIn;
  } catch {
    throw new Error(SAVE_ERROR);
  }
}
