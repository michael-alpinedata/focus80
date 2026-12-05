import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  loadProjectHistory,
  type ProjectHistoryData,
  type RoadmapExtensionsClient,
} from '../lib/project-roadmap-extensions';

interface Props {
  client: RoadmapExtensionsClient;
  projectId: string;
}

export default function ProjectHistoryPanel({ client, projectId }: Props) {
  const [history, setHistory] = useState<ProjectHistoryData>({
    completedActions: [],
    refusedActions: [],
    sidelinedIdeas: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void loadProjectHistory(client, projectId)
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Impossible de charger l’historique du projet.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client, projectId]);

  if (loading) {
    return <ActivityIndicator accessibilityLabel="Chargement de l’historique" />;
  }
  if (error) {
    return <Text accessibilityLiveRegion="polite">{error}</Text>;
  }

  return (
    <View accessibilityLabel="Historique du projet en lecture seule" style={styles.container}>
      <Text style={styles.heading}>Historique du projet (lecture seule)</Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Actions terminées</Text>
        {history.completedActions.length === 0 ? (
          <Text style={styles.empty}>Aucune action terminée pour le moment.</Text>
        ) : (
          history.completedActions.map((item) => (
            <View key={item.id} style={styles.item}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              {item.completed_at ? (
                <Text style={styles.meta}>
                  Validée le {new Date(item.completed_at).toLocaleDateString('fr-FR')}
                </Text>
              ) : null}
            </View>
          ))
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Propositions refusées</Text>
        {history.refusedActions.length === 0 ? (
          <Text style={styles.empty}>Aucune proposition refusée pour le moment.</Text>
        ) : (
          history.refusedActions.map((item) => (
            <View key={item.id} style={styles.item}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              {item.rejection_reason ? (
                <Text style={styles.meta}>Motif : {item.rejection_reason}</Text>
              ) : null}
            </View>
          ))
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Idées mises de côté</Text>
        {history.sidelinedIdeas.length === 0 ? (
          <Text style={styles.empty}>Aucune idée mise de côté pour le moment.</Text>
        ) : (
          history.sidelinedIdeas.map((idea) => (
            <View key={idea.id} style={styles.item}>
              <Text style={styles.itemTitle}>{idea.content}</Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dde5df',
    backgroundColor: '#f8fbf9',
  },
  heading: { fontSize: 17, fontWeight: '700', color: '#222' },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#1f4d3a' },
  item: { paddingVertical: 6, borderBottomWidth: 1, borderColor: '#e6ece8' },
  itemTitle: { fontSize: 14, color: '#222', fontWeight: '600' },
  meta: { fontSize: 13, color: '#555', marginTop: 2 },
  empty: { fontSize: 13, color: '#555', marginTop: 4 },
});
