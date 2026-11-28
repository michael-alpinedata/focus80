import type { Session, SupabaseClient } from '@supabase/supabase-js';

export interface Profile {
  id: string;
  created_at: string;
}

type AuthClient = Pick<SupabaseClient, 'auth' | 'from'>;

export type AuthAction =
  | 'signUp'
  | 'signIn'
  | 'signOut'
  | 'restore'
  | 'profile';

const NETWORK_ERROR =
  'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.';

export function getUserFacingAuthError(
  action: AuthAction,
  error: unknown,
): string {
  const providerError =
    typeof error === 'object' && error !== null
      ? (error as { code?: unknown; message?: unknown; name?: unknown; status?: unknown })
      : {};
  const code = typeof providerError.code === 'string' ? providerError.code : '';
  const details =
    typeof providerError.message === 'string' ? providerError.message : '';
  const name = typeof providerError.name === 'string' ? providerError.name : '';
  const status =
    typeof providerError.status === 'number' ? providerError.status : undefined;
  const isNetworkError =
    name === 'TypeError' ||
    /network|fetch failed|failed to fetch|timeout|offline/i.test(details);

  if (isNetworkError) {
    return NETWORK_ERROR;
  }

  switch (action) {
    case 'signIn':
      if (
        status === 400 ||
        ['invalid_credentials', 'invalid_grant', 'user_not_found'].includes(code)
      ) {
        return 'Adresse e-mail ou mot de passe invalide.';
      }
      return 'Connexion impossible pour le moment. Réessayez.';
    case 'signUp':
      if (
        code === 'weak_password' ||
        /password.*(weak|short|least)|invalid email/i.test(details)
      ) {
        return 'Vérifiez votre adresse e-mail et choisissez un mot de passe valide.';
      }
      return 'Impossible de créer le compte pour le moment. Réessayez.';
    case 'signOut':
      return 'La déconnexion n’a pas abouti. Réessayez.';
    case 'restore':
      return 'La session n’a pas pu être restaurée. Vérifiez votre connexion puis réessayez.';
    case 'profile':
      return 'Le profil n’a pas pu être chargé. Vérifiez votre connexion puis réessayez.';
  }
}

async function ensureProfile(
  client: AuthClient,
  userId: string,
): Promise<Profile> {
  try {
    const { data, error } = await client
      .from('profiles')
      .upsert({ id: userId }, { onConflict: 'id' })
      .select('id, created_at')
      .single();

    if (error || !data) {
      throw error ?? new Error('Profile data is unavailable');
    }

    return data as Profile;
  } catch (error) {
    throw new Error(getUserFacingAuthError('profile', error));
  }
}

async function loadProfile(
  client: AuthClient,
  userId: string,
): Promise<{ profile: Profile | null; profileError: string | null }> {
  try {
    return { profile: await ensureProfile(client, userId), profileError: null };
  } catch (error) {
    return {
      profile: null,
      profileError: getUserFacingAuthError('profile', error),
    };
  }
}

export async function restoreAuthSession(
  client: AuthClient,
): Promise<{
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
}> {
  let session: Session | null;
  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      throw error;
    }
    session = data.session;
  } catch (error) {
    throw new Error(getUserFacingAuthError('restore', error));
  }

  if (!session) {
    return { session: null, profile: null, profileError: null };
  }

  return { session, ...(await loadProfile(client, session.user.id)) };
}

export async function signUp(
  client: AuthClient,
  email: string,
  password: string,
): Promise<{
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
  confirmationRequired: boolean;
}> {
  let data;
  try {
    const response = await client.auth.signUp({ email, password });
    if (response.error) {
      throw response.error;
    }
    data = response.data;
  } catch (error) {
    throw new Error(getUserFacingAuthError('signUp', error));
  }

  if (!data.session) {
    return {
      session: null,
      profile: null,
      profileError: null,
      confirmationRequired: true,
    };
  }

  return {
    session: data.session,
    ...(await loadProfile(client, data.session.user.id)),
    confirmationRequired: false,
  };
}

export async function signIn(
  client: AuthClient,
  email: string,
  password: string,
): Promise<{
  session: Session;
  profile: Profile | null;
  profileError: string | null;
}> {
  let data;
  try {
    const response = await client.auth.signInWithPassword({ email, password });
    if (response.error) {
      throw response.error;
    }
    data = response.data;
  } catch (error) {
    throw new Error(getUserFacingAuthError('signIn', error));
  }

  if (!data.session) {
    throw new Error(getUserFacingAuthError('signIn', null));
  }

  return {
    session: data.session,
    ...(await loadProfile(client, data.session.user.id)),
  };
}

export async function signOut(client: AuthClient): Promise<void> {
  try {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) {
      throw error;
    }
  } catch (error) {
    throw new Error(getUserFacingAuthError('signOut', error));
  }
}
