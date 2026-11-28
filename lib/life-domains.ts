import type { SupabaseClient } from '@supabase/supabase-js';

export interface LifeDomain {
  id: string;
  name: string;
  is_active: boolean;
}

type LifeDomainClient = Pick<SupabaseClient, 'from'>;

const REQUIRED_NAME_ERROR = 'Le nom est requis.';
const DUPLICATE_NAME_ERROR = 'Ce nom existe déjà.';
const SAVE_ERROR = 'Impossible d’enregistrer ce domaine. Réessayez.';
const LOAD_ERROR = 'Impossible de charger vos domaines. Vérifiez votre connexion puis réessayez.';

export function normalizeLifeDomainName(name: string): string {
  return name.trim();
}

export function validateLifeDomainName(
  name: string,
  domains: LifeDomain[],
  excludeId?: string,
): string | null {
  const normalizedName = normalizeLifeDomainName(name);
  if (!normalizedName) {
    return REQUIRED_NAME_ERROR;
  }

  const nameKey = normalizedName.toLowerCase();
  if (
    domains.some(
      (domain) =>
        domain.id !== excludeId && domain.name.trim().toLowerCase() === nameKey,
    )
  ) {
    return DUPLICATE_NAME_ERROR;
  }

  return null;
}

function getSaveError(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  ) {
    return DUPLICATE_NAME_ERROR;
  }
  return SAVE_ERROR;
}

export async function loadLifeDomains(
  client: LifeDomainClient,
): Promise<LifeDomain[]> {
  try {
    const { data, error } = await client
      .from('life_domains')
      .select('id, name, is_active')
      .order('created_at', { ascending: true });

    if (error || !data) {
      throw error ?? new Error('Life domains are unavailable');
    }

    return data as LifeDomain[];
  } catch {
    throw new Error(LOAD_ERROR);
  }
}

export async function saveLifeDomain(
  client: LifeDomainClient,
  name: string,
  domains: LifeDomain[],
  id?: string,
): Promise<LifeDomain> {
  const validationError = validateLifeDomainName(name, domains, id);
  if (validationError) {
    throw new Error(validationError);
  }

  const normalizedName = normalizeLifeDomainName(name);
  try {
    const query = client.from('life_domains');
    const { data, error } = await (id
      ? query
          .update({ name: normalizedName })
          .eq('id', id)
          .select('id, name, is_active')
          .single()
      : query
          .insert({ name: normalizedName })
          .select('id, name, is_active')
          .single());

    if (error || !data) {
      throw error ?? new Error('Life domain is unavailable');
    }

    return data as LifeDomain;
  } catch (error) {
    throw new Error(getSaveError(error));
  }
}

export async function deactivateLifeDomain(
  client: LifeDomainClient,
  id: string,
): Promise<LifeDomain> {
  try {
    const { data, error } = await client
      .from('life_domains')
      .update({ is_active: false })
      .eq('id', id)
      .select('id, name, is_active')
      .single();

    if (error || !data) {
      throw error ?? new Error('Life domain is unavailable');
    }

    return data as LifeDomain;
  } catch {
    throw new Error(SAVE_ERROR);
  }
}
