import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { Session } from '@supabase/supabase-js';
import {
  getUserFacingAuthError,
  restoreAuthSession,
  signIn,
  signOut,
  signUp,
  type Profile,
} from './lib/auth';
import { supabase } from './lib/supabase';
import LifeDomainsScreen from './components/LifeDomainsScreen';
import ProjectsScreen from './components/ProjectsScreen';
import EnergyCheckInsScreen from './components/EnergyCheckInsScreen';
import CheckInPrompt from './components/CheckInPrompt';
import {
  dismissCheckInPrompt,
  shouldPromptForCheckIn,
} from './lib/check-in-prompts';

type AuthMode = 'signIn' | 'signUp';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<AuthMode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [domainsVisible, setDomainsVisible] = useState(false);
  const [projectsVisible, setProjectsVisible] = useState(false);
  const [checkInsVisible, setCheckInsVisible] = useState(false);
  const [checkInPromptVisible, setCheckInPromptVisible] = useState(false);
  const operation = useRef(0);

  useEffect(() => {
    let active = true;
    const updateSession = (
      nextSession: Session | null,
      nextProfile: Profile | null = null,
      profileError: string | null = null,
    ) => {
      const currentOperation = ++operation.current;
      setSession(nextSession);
      setProfile(nextProfile);
      setErrorMessage(profileError ?? '');

      if (!nextSession) {
        setLoading(false);
        return;
      }

      setLoading(nextProfile === null);
      if (nextProfile) {
        return;
      }
      if (profileError) {
        setLoading(false);
        return;
      }

      void restoreAuthSessionForUser(nextSession, currentOperation);
    };

    const restoreAuthSessionForUser = async (
      nextSession: Session,
      currentOperation: number,
    ) => {
      try {
        const restored = await restoreAuthSession(supabase);
        if (
          active &&
          operation.current === currentOperation &&
          restored.session?.user.id === nextSession.user.id
        ) {
          setProfile(restored.profile);
          setErrorMessage(restored.profileError ?? '');
        }
      } catch (error) {
        if (active && operation.current === currentOperation) {
          setErrorMessage(
            getUserFacingAuthError('profile', error),
          );
        }
      } finally {
        if (active && operation.current === currentOperation) {
          setLoading(false);
        }
      }
    };

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') {
        updateSession(null);
      } else if (event === 'TOKEN_REFRESHED' && nextSession) {
        setSession(nextSession);
      }
    });

    void restoreAuthSession(supabase)
      .then(
        ({
          session: restoredSession,
          profile: restoredProfile,
          profileError,
        }) => {
          if (active) {
            updateSession(restoredSession, restoredProfile, profileError);
          }
        }
      )
      .catch((error: unknown) => {
        if (active) {
          ++operation.current;
          setSession(null);
          setProfile(null);
          setErrorMessage(getUserFacingAuthError('restore', error));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
      ++operation.current;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setCheckInPromptVisible(false);
      return;
    }

    const userId = session.user.id;
    let active = true;
    let evaluating = false;
    const evaluatePrompt = async (
      opportunity: 'launch' | 'foreground',
    ) => {
      if (evaluating) {
        return;
      }

      evaluating = true;
      try {
        const shouldPrompt = await shouldPromptForCheckIn(userId, opportunity);
        if (active && shouldPrompt) {
          setCheckInPromptVisible(true);
        }
      } finally {
        evaluating = false;
      }
    };

    void evaluatePrompt('launch');
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void evaluatePrompt('foreground');
      }
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [session?.user.id]);

  const dismissPrompt = () => {
    setCheckInPromptVisible(false);
    if (session) {
      void dismissCheckInPrompt(session.user.id);
    }
  };

  const openPromptCheckIn = () => {
    setCheckInPromptVisible(false);
    setCheckInsVisible(true);
  };

  const checkInPrompt = checkInPromptVisible ? (
    <CheckInPrompt
      onCheckIn={openPromptCheckIn}
      onDismiss={dismissPrompt}
    />
  ) : null;

  const submit = async () => {
    setBusy(true);
    setErrorMessage('');
    setNotice('');

    try {
      if (mode === 'signUp') {
        const result = await signUp(supabase, email.trim(), password);
        if (result.confirmationRequired) {
          setNotice(
            'Confirmez votre adresse e-mail avant de vous connecter. Si le message ne vous parvient pas, vérifiez l’adresse saisie et vos courriers indésirables.',
          );
        } else if (result.session) {
          setSession(result.session);
          setProfile(result.profile);
          setErrorMessage(result.profileError ?? '');
        }
      } else {
        const result = await signIn(supabase, email.trim(), password);
        setSession(result.session);
        setProfile(result.profile);
        setErrorMessage(result.profileError ?? '');
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : getUserFacingAuthError(mode, error),
      );
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    setErrorMessage('');
    setNotice('');

    try {
      await signOut(supabase);
      setSession(null);
      setProfile(null);
      setPassword('');
      setNotice('Vous êtes déconnecté.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : getUserFacingAuthError('signOut', error),
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator
          accessibilityLabel="Chargement de votre session"
          size="large"
        />
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          Chargement de votre session…
        </Text>
        <StatusBar style="auto" />
      </View>
    );
  }

  if (session) {
    if (checkInsVisible) {
      return (
        <View style={styles.authenticatedScreen}>
          {checkInPrompt}
          <View style={styles.authenticatedContent}>
            <EnergyCheckInsScreen
              client={supabase}
              onBack={() => setCheckInsVisible(false)}
            />
          </View>
          <StatusBar style="auto" />
        </View>
      );
    }
    if (projectsVisible) {
      return (
        <View style={styles.authenticatedScreen}>
          {checkInPrompt}
          <View style={styles.authenticatedContent}>
            <ProjectsScreen
              client={supabase}
              onBack={() => setProjectsVisible(false)}
            />
          </View>
          <StatusBar style="auto" />
        </View>
      );
    }
    if (domainsVisible) {
      return (
        <View style={styles.authenticatedScreen}>
          {checkInPrompt}
          <View style={styles.authenticatedContent}>
            <LifeDomainsScreen
              client={supabase}
              onBack={() => setDomainsVisible(false)}
            />
          </View>
          <StatusBar style="auto" />
        </View>
      );
    }

    return (
      <View style={styles.container}>
        {checkInPrompt}
        <Text style={styles.title}>Focus80</Text>
        <Text style={styles.message}>Vous êtes connecté avec {session.user.email}.</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setDomainsVisible(true)}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Gérer mes domaines</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setProjectsVisible(true)}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Mes projets</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setCheckInsVisible(true)}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Check-in énergie</Text>
        </Pressable>
        {profile ? (
          <Text style={styles.message}>Votre profil est prêt.</Text>
        ) : (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {errorMessage || 'Votre profil est indisponible pour le moment.'}
          </Text>
        )}
        {!profile && (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={async () => {
              setLoading(true);
              try {
                const restored = await restoreAuthSession(supabase);
                setSession(restored.session);
                setProfile(restored.profile);
                setErrorMessage(restored.profileError ?? '');
              } catch (error) {
                setErrorMessage(getUserFacingAuthError('profile', error));
              } finally {
                setLoading(false);
              }
            }}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Réessayer</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={logout}
          style={[styles.button, busy && styles.disabledButton]}
        >
          <Text style={styles.buttonText}>
            {busy ? 'Déconnexion…' : 'Se déconnecter'}
          </Text>
        </Pressable>
        {profile && errorMessage ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {errorMessage}
          </Text>
        ) : null}
        <StatusBar style="auto" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Focus80</Text>
      <Text style={styles.message}>
        {mode === 'signIn' ? 'Connectez-vous' : 'Créez votre compte'}
      </Text>
      <View style={styles.modeButtons}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: mode === 'signIn' }}
          disabled={busy}
          onPress={() => {
            setMode('signIn');
            setErrorMessage('');
            setNotice('');
          }}
          style={styles.modeButton}
        >
          <Text style={styles.modeButtonText}>Connexion</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: mode === 'signUp' }}
          disabled={busy}
          onPress={() => {
            setMode('signUp');
            setErrorMessage('');
            setNotice('');
          }}
          style={styles.modeButton}
        >
          <Text style={styles.modeButtonText}>Créer un compte</Text>
        </Pressable>
      </View>
      <TextInput
        accessibilityLabel="Adresse e-mail"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        onChangeText={setEmail}
        placeholder="Adresse e-mail"
        style={styles.input}
        textContentType="emailAddress"
        value={email}
      />
      <TextInput
        accessibilityLabel="Mot de passe"
        autoCapitalize="none"
        autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
        onChangeText={setPassword}
        placeholder="Mot de passe"
        secureTextEntry
        style={styles.input}
        textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
        value={password}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy || !email.trim() || !password}
        onPress={submit}
        style={[
          styles.button,
          (busy || !email.trim() || !password) && styles.disabledButton,
        ]}
      >
        <Text style={styles.buttonText}>
          {busy
            ? 'Chargement…'
            : mode === 'signIn'
              ? 'Se connecter'
              : 'Créer mon compte'}
        </Text>
      </Pressable>
      {errorMessage ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {errorMessage}
        </Text>
      ) : null}
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {notice}
        </Text>
      ) : null}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  authenticatedScreen: {
    flex: 1,
  },
  authenticatedContent: {
    flex: 1,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    padding: 24,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '600',
    color: '#222',
  },
  message: {
    marginTop: 8,
    fontSize: 16,
    color: '#555',
    textAlign: 'center',
  },
  modeButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
    marginBottom: 8,
  },
  modeButton: {
    padding: 12,
    minHeight: 44,
  },
  modeButtonText: {
    color: '#1f4d3a',
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    width: '100%',
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#777',
    borderRadius: 6,
    paddingHorizontal: 12,
    marginTop: 12,
    fontSize: 16,
  },
  button: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 6,
    backgroundColor: '#1f4d3a',
    marginTop: 20,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.55,
  },
  secondaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  secondaryButtonText: {
    color: '#1f4d3a',
    fontSize: 16,
    fontWeight: '600',
  },
  error: {
    color: '#a11',
    marginTop: 16,
    textAlign: 'center',
  },
  notice: {
    color: '#1f4d3a',
    marginTop: 16,
    textAlign: 'center',
  },
});
