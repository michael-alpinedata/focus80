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
import DashboardScreen from './components/DashboardScreen';
import HomeScreen from './components/HomeScreen';
import MemoryControlScreen from './components/MemoryControlScreen';
import SettingsScreen from './components/SettingsScreen';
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
  const [memoryControlVisible, setMemoryControlVisible] = useState(false);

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
      <View style={styles.authPage}>
        <View style={styles.container}>
          <ActivityIndicator
            accessibilityLabel="Chargement de votre session"
            color="#1B4D3E"
            size="large"
          />
          <Text accessibilityLiveRegion="polite" style={styles.message}>
            Chargement de votre session…
          </Text>
          <StatusBar style="auto" />
        </View>
      </View>
    );
  }

  const handleSelectNavTab = (tab: NavTab) => {
    setCheckInsVisible(false);
    setDomainsVisible(false);
    setMemoryControlVisible(false);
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
          <View style={styles.authenticatedContent}>
            <DashboardScreen
              client={supabase}
              onBack={() => handleSelectNavTab('home')}
            />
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
          <View style={styles.authenticatedContent}>
            {memoryControlVisible ? (
              <MemoryControlScreen
                client={supabase}
                onBack={() => setMemoryControlVisible(false)}
                userId={session.user.id}
              />
            ) : (
              <SettingsScreen
                busy={busy}
                client={supabase}
                onOpenCheckIn={() => setCheckInsVisible(true)}
                onOpenDomains={() => setDomainsVisible(true)}
                onOpenMemoryControl={() => setMemoryControlVisible(true)}
                onSignOut={logout}
                userEmail={session.user.email ?? ''}
                userId={session.user.id}
              />
            )}
          </View>
          {navBar}
          <StatusBar style="auto" />
        </View>
      );
    }

    return (
      <View style={styles.authenticatedScreen}>
        {checkInPrompt}
        <View style={styles.topHeader}>
          <View style={styles.topHeaderInner}>
            <Text style={styles.brandMark}>Focus80</Text>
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
                style={styles.quickAccessButtonAccent}
              >
                <Text style={styles.quickAccessTextAccent}>Check-in énergie</Text>
              </Pressable>
            </View>
          </View>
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
    <View style={styles.authPage}>
      <View style={styles.container}>
        <View style={styles.brandBadge}>
          <Text style={styles.brandBadgeText}>80 % suffit pour avancer</Text>
        </View>
        <Text style={styles.title}>Focus80</Text>
        <Text style={styles.message}>
          {mode === 'signIn'
            ? 'Connectez-vous pour retrouver votre prochaine action.'
            : 'Créez votre compte et avancez sereinement.'}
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
            style={[styles.modeButton, mode === 'signIn' && styles.modeButtonActive]}
          >
            <Text
              style={[
                styles.modeButtonText,
                mode === 'signIn' && styles.modeButtonTextActive,
              ]}
            >
              Connexion
            </Text>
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
            style={[styles.modeButton, mode === 'signUp' && styles.modeButtonActive]}
          >
            <Text
              style={[
                styles.modeButtonText,
                mode === 'signUp' && styles.modeButtonTextActive,
              ]}
            >
              Créer un compte
            </Text>
          </Pressable>
        </View>
        <TextInput
          accessibilityLabel="Adresse e-mail"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          onChangeText={setEmail}
          placeholder="Adresse e-mail"
          placeholderTextColor="#7D8D83"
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
          placeholderTextColor="#7D8D83"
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
          <View style={styles.errorBanner}>
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {errorMessage}
            </Text>
          </View>
        ) : null}
        {notice ? (
          <View style={styles.noticeBanner}>
            <Text accessibilityLiveRegion="polite" style={styles.notice}>
              {notice}
            </Text>
          </View>
        ) : null}
        <StatusBar style="auto" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  authenticatedScreen: {
    flex: 1,
    backgroundColor: '#F4F6F1',
  },
  authenticatedContent: {
    flex: 1,
    backgroundColor: '#F4F6F1',
  },
  topHeader: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#DCE5DC',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
  },
  topHeaderInner: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandMark: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1B4D3E',
    letterSpacing: -0.3,
  },
  quickAccessBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  quickAccessButton: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F6FAF7',
    borderWidth: 1,
    borderColor: '#CED9D1',
  },
  quickAccessButtonAccent: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#E5F0EA',
    borderWidth: 1,
    borderColor: '#C1D8C9',
  },
  quickAccessText: {
    color: '#1B4D3E',
    fontSize: 13,
    fontWeight: '600',
  },
  quickAccessTextAccent: {
    color: '#1B4D3E',
    fontSize: 13,
    fontWeight: '700',
  },
  profileWarningBox: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  authPage: {
    flex: 1,
    backgroundColor: '#F4F6F1',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  container: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    padding: 28,
    shadowColor: '#132A1E',
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  brandBadge: {
    backgroundColor: '#E7F2EB',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 10,
  },
  brandBadgeText: {
    color: '#1B4D3E',
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    color: '#16231D',
    letterSpacing: -0.5,
  },
  message: {
    marginTop: 8,
    fontSize: 15,
    color: '#52635A',
    textAlign: 'center',
    lineHeight: 22,
  },
  modeButtons: {
    width: '100%',
    flexDirection: 'row',
    backgroundColor: '#EDF2EE',
    padding: 4,
    borderRadius: 12,
    marginTop: 22,
    marginBottom: 8,
    gap: 4,
  },
  modeButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  modeButtonActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CED9D1',
    shadowColor: '#132A1E',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  modeButtonText: {
    color: '#52635A',
    fontSize: 14,
    fontWeight: '600',
  },
  modeButtonTextActive: {
    color: '#1B4D3E',
    fontWeight: '700',
  },
  input: {
    width: '100%',
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    marginTop: 12,
    fontSize: 15,
    color: '#16231D',
  },
  button: {
    width: '100%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
    marginTop: 18,
    shadowColor: '#1B4D3E',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.5,
  },
  secondaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    marginTop: 10,
  },
  secondaryButtonText: {
    color: '#1B4D3E',
    fontSize: 14,
    fontWeight: '600',
  },
  errorBanner: {
    width: '100%',
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FDF2F2',
    borderWidth: 1,
    borderColor: '#F1C7C7',
  },
  error: {
    color: '#9B2C2C',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  noticeBanner: {
    width: '100%',
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#EDF6F0',
    borderWidth: 1,
    borderColor: '#C5DDD0',
  },
  notice: {
    color: '#1B4D3E',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
