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
import AppNavigation, { type NavTab } from './components/AppNavigation';
import HomeScreen from './components/HomeScreen';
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
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>(
    undefined,
  );
  const [projectCreateMode, setProjectCreateMode] = useState<
    'none' | 'guided' | 'manual'
  >('none');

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

  const handleSelectNavTab = (tab: NavTab) => {
    setCheckInsVisible(false);
    setDomainsVisible(false);
    setProjectsVisible(tab === 'projects');
    setSelectedProjectId(undefined);
    setProjectCreateMode('none');
    setActiveTab(tab);
  };

  const openProjectsView = (
    projectId?: string,
    createMode: 'none' | 'guided' | 'manual' = 'none',
  ) => {
    setCheckInsVisible(false);
    setDomainsVisible(false);
    setSelectedProjectId(projectId);
    setProjectCreateMode(createMode);
    setProjectsVisible(true);
    setActiveTab('projects');
  };

  if (session) {
    const navBar = (
      <AppNavigation activeTab={activeTab} onSelectTab={handleSelectNavTab} />
    );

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
          {navBar}
          <StatusBar style="auto" />
        </View>
      );
    }
    if (projectsVisible || activeTab === 'projects') {
      return (
        <View style={styles.authenticatedScreen}>
          {checkInPrompt}
          <View style={styles.authenticatedContent}>
            <ProjectsScreen
              client={supabase}
              initialCreateMode={projectCreateMode}
              initialSelectedProjectId={selectedProjectId}
              onBack={() => {
                setProjectsVisible(false);
                setSelectedProjectId(undefined);
                setProjectCreateMode('none');
                setActiveTab('home');
              }}
            />
          </View>
          {navBar}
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
          {navBar}
          <StatusBar style="auto" />
        </View>
      );
    }
    if (activeTab === 'dashboard') {
      return (
        <View style={styles.authenticatedScreen}>
          {checkInPrompt}
          <View style={styles.container}>
            <Text style={styles.title}>Tableau de bord personnel</Text>
            <Text style={styles.message}>
              Suivi de progression et synthèses bienveillantes disponibles ici prochainement.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => handleSelectNavTab('home')}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Retour à l’accueil</Text>
            </Pressable>
          </View>
          {navBar}
          <StatusBar style="auto" />
        </View>
      );
    }
    if (activeTab === 'settings') {
      return (
        <View style={styles.authenticatedScreen}>
          {checkInPrompt}
          <View style={styles.container}>
            <Text style={styles.title}>Réglages</Text>
            <Text style={styles.message}>
              Connecté avec {session.user.email}.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setDomainsVisible(true)}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Gérer mes domaines</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setCheckInsVisible(true)}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Check-in énergie</Text>
            </Pressable>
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
          </View>
          {navBar}
          <StatusBar style="auto" />
        </View>
      );
    }

    return (
      <View style={styles.authenticatedScreen}>
        {checkInPrompt}
        <View style={styles.quickAccessBar}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setDomainsVisible(true)}
            style={styles.quickAccessButton}
          >
            <Text style={styles.quickAccessText}>Gérer mes domaines</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => openProjectsView()}
            style={styles.quickAccessButton}
          >
            <Text style={styles.quickAccessText}>Mes projets</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setCheckInsVisible(true)}
            style={styles.quickAccessButton}
          >
            <Text style={styles.quickAccessText}>Check-in énergie</Text>
          </Pressable>
        </View>
        {!profile ? (
          <View style={styles.profileWarningBox}>
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {errorMessage || 'Votre profil est indisponible pour le moment.'}
            </Text>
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
          </View>
        ) : null}
        {profile && errorMessage ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {errorMessage}
          </Text>
        ) : null}
        <View style={styles.authenticatedContent}>
          <HomeScreen
            client={supabase}
            forcedMode={activeTab === 'assistant' ? 'assistant' : undefined}
            onOpenCheckIn={() => setCheckInsVisible(true)}
            onOpenDomains={() => setDomainsVisible(true)}
            onOpenProjects={(projectId) => openProjectsView(projectId)}
            onStartGuidedProject={() => openProjectsView(undefined, 'guided')}
            onStartManualProject={() => openProjectsView(undefined, 'manual')}
            userId={session.user.id}
          />
        </View>
        {navBar}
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
  quickAccessBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderColor: '#e4ece7',
    backgroundColor: '#f8fbf9',
  },
  quickAccessButton: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d0dfd5',
  },
  quickAccessText: {
    color: '#1f4d3a',
    fontSize: 13,
    fontWeight: '600',
  },
  profileWarningBox: {
    alignItems: 'center',
    paddingHorizontal: 16,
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
