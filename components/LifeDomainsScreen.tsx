import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  deactivateLifeDomain,
  loadLifeDomains,
  saveLifeDomain,
  type LifeDomain,
} from '../lib/life-domains';

interface LifeDomainsScreenProps {
  client: Pick<SupabaseClient, 'from'>;
  onBack: () => void;
}

export default function LifeDomainsScreen({
  client,
  onBack,
}: LifeDomainsScreenProps) {
  const [domains, setDomains] = useState<LifeDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [formDomain, setFormDomain] = useState<LifeDomain | null | undefined>();
  const [name, setName] = useState('');
  const [confirmingDeactivation, setConfirmingDeactivation] =
    useState<LifeDomain | null>(null);

  const refreshDomains = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      setDomains(await loadLifeDomains(client));
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Impossible de charger vos domaines.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshDomains();
  }, [client]);

  const openForm = (domain?: LifeDomain) => {
    setFormDomain(domain ?? null);
    setName(domain?.name ?? '');
    setErrorMessage('');
  };

  const closeForm = () => {
    setFormDomain(undefined);
    setName('');
    setErrorMessage('');
  };

  const submitForm = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      await saveLifeDomain(
        client,
        name,
        domains,
        formDomain?.id,
      );
      closeForm();
      await refreshDomains();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Impossible d’enregistrer ce domaine.',
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmDeactivation = async () => {
    if (!confirmingDeactivation) return;

    setSaving(true);
    setErrorMessage('');
    try {
      await deactivateLifeDomain(client, confirmingDeactivation.id);
      setConfirmingDeactivation(null);
      await refreshDomains();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Impossible d’enregistrer ce domaine.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        onPress={onBack}
        style={styles.backButton}
      >
        <Text style={styles.secondaryButtonText}>Retour</Text>
      </Pressable>
      <Text style={styles.title}>Mes domaines de vie</Text>

      {formDomain !== undefined ? (
        <View style={styles.form}>
          <Text style={styles.sectionTitle}>
            {formDomain ? 'Modifier le domaine' : 'Créer un domaine'}
          </Text>
          <TextInput
            accessibilityLabel="Nom du domaine"
            autoCapitalize="sentences"
            onChangeText={setName}
            placeholder="Nom"
            returnKeyType="done"
            style={styles.input}
            value={name}
          />
          {errorMessage ? (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {errorMessage}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={closeForm}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Annuler</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={submitForm}
              style={[styles.button, saving && styles.disabledButton]}
            >
              <Text style={styles.buttonText}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => openForm()}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Créer un domaine</Text>
          </Pressable>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator
                accessibilityLabel="Chargement des domaines"
                size="small"
              />
              <Text accessibilityLiveRegion="polite" style={styles.message}>
                Chargement des domaines…
              </Text>
            </View>
          ) : (
            <ScrollView
              accessibilityLabel="Liste des domaines de vie"
              contentContainerStyle={styles.domainList}
            >
              {domains.map((domain) => (
                <View key={domain.id} style={styles.domainCard}>
                  <View style={styles.domainDetails}>
                    <Text style={styles.domainName}>{domain.name}</Text>
                    <Text style={styles.status}>
                      {domain.is_active ? 'Actif' : 'Désactivé'}
                    </Text>
                  </View>
                  <View style={styles.actions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openForm(domain)}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryButtonText}>Modifier</Text>
                    </Pressable>
                    {domain.is_active ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setErrorMessage('');
                          setConfirmingDeactivation(domain);
                        }}
                        style={styles.secondaryButton}
                      >
                        <Text style={styles.secondaryButtonText}>Désactiver</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {confirmingDeactivation?.id === domain.id ? (
                    <View
                      accessibilityLiveRegion="polite"
                      style={styles.confirmation}
                    >
                      <Text style={styles.message}>
                        Désactiver « {domain.name} » ? Les projets associés seront conservés.
                      </Text>
                      <View style={styles.actions}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={saving}
                          onPress={() => setConfirmingDeactivation(null)}
                          style={styles.secondaryButton}
                        >
                          <Text style={styles.secondaryButtonText}>Annuler</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          disabled={saving}
                          onPress={confirmDeactivation}
                          style={[styles.button, saving && styles.disabledButton]}
                        >
                          <Text style={styles.buttonText}>
                            {saving ? 'Désactivation…' : 'Confirmer'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
              {domains.length === 0 ? (
                <Text style={styles.message}>Aucun domaine pour le moment.</Text>
              ) : null}
            </ScrollView>
          )}
          {errorMessage ? (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {errorMessage}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 680,
    padding: 24,
    backgroundColor: '#F4F6F1',
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  title: {
    marginTop: 12,
    fontSize: 24,
    fontWeight: '700',
    color: '#16231D',
    textAlign: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#16231D',
  },
  form: {
    width: '100%',
    marginTop: 24,
  },
  input: {
    width: '100%',
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 12,
    fontSize: 16,
    color: '#16231D',
  },
  button: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondaryButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  secondaryButtonText: {
    color: '#1B4D3E',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  disabledButton: {
    opacity: 0.55,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  loading: {
    alignItems: 'center',
    marginTop: 24,
  },
  message: {
    marginTop: 8,
    fontSize: 15,
    color: '#555',
    textAlign: 'center',
  },
  error: {
    color: '#a11',
    marginTop: 12,
    textAlign: 'center',
  },
  domainList: {
    gap: 12,
    paddingTop: 20,
    paddingBottom: 24,
  },
  domainCard: {
    width: '100%',
    padding: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
  },
  domainDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  domainName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#222',
  },
  status: {
    color: '#555',
    fontSize: 14,
  },
  confirmation: {
    marginTop: 10,
    padding: 10,
    backgroundColor: '#f5f7f5',
    borderRadius: 6,
  },
});
