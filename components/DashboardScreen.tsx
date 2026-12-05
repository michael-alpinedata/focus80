import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  loadDashboardMetrics,
  requestPeriodicInsights,
  type DashboardClient,
  type DashboardMetrics,
  type PeriodicInsightsResult,
} from '../lib/dashboard';

interface Props {
  client: DashboardClient;
  onBack?: () => void;
}

export default function DashboardScreen({ client, onBack }: Props) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [insights, setInsights] = useState<PeriodicInsightsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [insightsBusy, setInsightsBusy] = useState(false);
  const [error, setError] = useState('');
  const [insightsError, setInsightsError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await loadDashboardMetrics(client);
      setMetrics(next);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger le tableau de bord.',
      );
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadInsights = async () => {
    if (!metrics || insightsBusy) return;
    setInsightsBusy(true);
    setInsightsError('');
    try {
      setInsights(await requestPeriodicInsights(client, metrics));
    } catch (err) {
      setInsightsError(
        err instanceof Error
          ? err.message
          : 'La synthèse IA est temporairement indisponible.',
      );
    } finally {
      setInsightsBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {onBack ? (
        <Pressable accessibilityRole="button" onPress={onBack}>
          <Text style={styles.link}>Retour</Text>
        </Pressable>
      ) : null}
      <Text style={styles.title}>Tableau de bord personnel</Text>
      <Text style={styles.subtitle}>
        Votre progression en un coup d’œil, sans note ni jugement.
      </Text>

      {loading ? (
        <ActivityIndicator accessibilityLabel="Chargement du tableau de bord" />
      ) : null}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}

      {!loading && metrics ? (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Régularité et accomplissements</Text>
            <Text style={styles.body}>
              Actions validées (y compris à 80 %) : {metrics.completedActionsCount}
            </Text>
            <Text style={styles.body}>
              Jours d’activité douce sur les 14 derniers jours :{' '}
              {metrics.activeDaysLast14}
            </Text>
            <Text style={styles.body}>
              Check-ins enregistrés : {metrics.checkInsCount}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Avancement des projets</Text>
            {metrics.projects.length === 0 ? (
              <Text style={styles.body}>
                Aucun projet pour le moment. Commencez à votre rythme.
              </Text>
            ) : (
              metrics.projects.map((proj) => (
                <View key={proj.projectId} style={styles.projectRow}>
                  <Text style={styles.projectTitle}>{proj.title}</Text>
                  <Text style={styles.meta}>
                    {proj.domainName} • {proj.status} • {proj.progressPercent} %
                  </Text>
                </View>
              ))
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Synthèse périodique bienveillante</Text>
            {!metrics.hasHistory ? (
              <Text style={styles.body}>
                Votre historique est encore léger : dès que vous aurez validé quelques actions ou check-ins, l’IA dégagera vos tendances ici.
              </Text>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  disabled={insightsBusy}
                  onPress={() => void loadInsights()}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryText}>
                    {insightsBusy
                      ? 'Analyse en cours…'
                      : 'Générer une synthèse bienveillante'}
                  </Text>
                </Pressable>
                {insights ? (
                  <View style={styles.insightsBox}>
                    <Text style={styles.body}>{insights.assistant_message}</Text>
                    {insights.trends.map((t, i) => (
                      <Text key={`t-${i}`} style={styles.meta}>
                        • Tendance : {t}
                      </Text>
                    ))}
                    {insights.facilitators.map((f, i) => (
                      <Text key={`f-${i}`} style={styles.meta}>
                        • Facteur facilitant : {f}
                      </Text>
                    ))}
                    {insights.blockers.map((b, i) => (
                      <Text key={`b-${i}`} style={styles.meta}>
                        • Point d’attention : {b}
                      </Text>
                    ))}
                  </View>
                ) : null}
                {insightsError ? (
                  <Text accessibilityLiveRegion="polite" style={styles.error}>
                    {insightsError}
                  </Text>
                ) : null}
              </>
            )}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 32,
  },
  link: { color: '#1f4d3a', fontWeight: '600', marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '700', color: '#222' },
  subtitle: { fontSize: 14, color: '#555', marginTop: 4, marginBottom: 14 },
  card: {
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dde5df',
    backgroundColor: '#fff',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#1f4d3a' },
  body: { fontSize: 14, color: '#333', marginTop: 6 },
  meta: { fontSize: 13, color: '#555', marginTop: 3 },
  projectRow: { paddingVertical: 6, borderBottomWidth: 1, borderColor: '#eee' },
  projectTitle: { fontSize: 15, fontWeight: '600', color: '#222' },
  primaryButton: {
    minHeight: 42,
    borderRadius: 6,
    backgroundColor: '#1f4d3a',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  primaryText: { color: '#fff', fontWeight: '600' },
  insightsBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 6,
    backgroundColor: '#f3f8f4',
  },
  error: { color: '#a11', marginTop: 8 },
});
