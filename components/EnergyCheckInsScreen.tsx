import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  loadEnergyCheckIns,
  MENTAL_STATES,
  saveEnergyCheckIn,
  type EnergyCheckIn,
  type MentalState,
} from '../lib/energy-check-ins';

interface EnergyCheckInsScreenProps {
  client: Pick<SupabaseClient, 'from'>;
  onBack: () => void;
}

function formatRecordedAt(value: string): string {
  return new Date(value).toLocaleString('fr-FR');
}

export default function EnergyCheckInsScreen({
  client,
  onBack,
}: EnergyCheckInsScreenProps) {
  const [checkIns, setCheckIns] = useState<EnergyCheckIn[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<EnergyCheckIn | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [mentalStates, setMentalStates] = useState<MentalState[]>([]);

  const refreshCheckIns = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      setCheckIns(await loadEnergyCheckIns(client));
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Impossible de charger vos check-ins.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshCheckIns();
  }, [client]);

  const openForm = (checkIn?: EnergyCheckIn) => {
    setEditing(checkIn ?? null);
    setEnergy(checkIn?.energy ?? null);
    setMentalStates(checkIn?.mental_states ?? []);
    setErrorMessage('');
    setFormVisible(true);
  };

  const closeForm = () => {
    setFormVisible(false);
    setEditing(null);
    setEnergy(null);
    setMentalStates([]);
    setErrorMessage('');
  };

  const toggleMentalState = (state: MentalState) => {
    setMentalStates((current) =>
      current.includes(state)
        ? current.filter((value) => value !== state)
        : [...current, state],
    );
  };

  const submitForm = async () => {
    if (energy === null) {
      setErrorMessage('Choisissez une énergie entière entre 1 et 5.');
      return;
    }

    setSaving(true);
    setErrorMessage('');
    try {
      await saveEnergyCheckIn(
        client,
        { energy, mental_states: mentalStates },
        editing?.id,
      );
      closeForm();
      await refreshCheckIns();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Impossible d’enregistrer ce check-in.',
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
      <Text style={styles.title}>Mes check-ins énergie</Text>

      {formVisible ? (
        <ScrollView contentContainerStyle={styles.form}>
          <Text style={styles.sectionTitle}>
            {editing ? 'Corriger un check-in' : 'Nouveau check-in'}
          </Text>
          <Text style={styles.prompt}>Votre énergie physique</Text>
          <View style={styles.options}>
            {[1, 2, 3, 4, 5].map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`Énergie ${value}`}
                accessibilityState={{ selected: energy === value }}
                onPress={() => setEnergy(value)}
                style={[
                  styles.energyOption,
                  energy === value && styles.selectedOption,
                ]}
              >
                <Text
                  style={[
                    styles.optionText,
                    energy === value && styles.selectedOptionText,
                  ]}
                >
                  {value}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.endpoints}>
            <Text style={styles.endpoint}>1 = Épuisé</Text>
            <Text style={styles.endpoint}>5 = Excellent</Text>
          </View>

          <Text style={styles.prompt}>Votre état mental (plusieurs choix)</Text>
          <View style={styles.stateOptions}>
            {MENTAL_STATES.map((state) => {
              const selected = mentalStates.includes(state);
              return (
                <Pressable
                  key={state}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={() => toggleMentalState(state)}
                  style={[
                    styles.stateOption,
                    selected && styles.selectedOption,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      selected && styles.selectedOptionText,
                    ]}
                  >
                    {state}
                  </Text>
                </Pressable>
              );
            })}
          </View>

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
        </ScrollView>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => openForm()}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Nouveau check-in</Text>
          </Pressable>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator
                accessibilityLabel="Chargement des check-ins"
                size="small"
              />
              <Text accessibilityLiveRegion="polite" style={styles.message}>
                Chargement des check-ins…
              </Text>
            </View>
          ) : (
            <ScrollView
              accessibilityLabel="Historique des check-ins"
              contentContainerStyle={styles.checkInList}
            >
              {checkIns.map((checkIn) => (
                <View key={checkIn.id} style={styles.checkInCard}>
                  <Text style={styles.recordedAt}>
                    {formatRecordedAt(checkIn.created_at)}
                  </Text>
                  <Text style={styles.message}>
                    Énergie : {checkIn.energy}/5
                  </Text>
                  <Text style={styles.message}>
                    État mental : {checkIn.mental_states.join(', ')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openForm(checkIn)}
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Corriger</Text>
                  </Pressable>
                </View>
              ))}
              {checkIns.length === 0 ? (
                <Text style={styles.message}>
                  Aucun check-in enregistré pour le moment.
                </Text>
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
    paddingTop: 24,
    paddingBottom: 24,
  },
  prompt: {
    marginTop: 20,
    fontSize: 16,
    fontWeight: '600',
    color: '#16231D',
  },
  options: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 12,
  },
  energyOption: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
  },
  stateOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  stateOption: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
  },
  selectedOption: {
    borderColor: '#1B4D3E',
    backgroundColor: '#E5F0EA',
  },
  optionText: {
    color: '#16231D',
    fontSize: 15,
  },
  selectedOptionText: {
    color: '#1B4D3E',
    fontWeight: '700',
  },
  endpoints: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  endpoint: {
    color: '#555',
    fontSize: 14,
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
    marginTop: 16,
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
  recordedAt: {
    color: '#555',
    fontSize: 14,
    fontWeight: '600',
  },
  error: {
    color: '#a11',
    marginTop: 12,
    textAlign: 'center',
  },
  checkInList: {
    gap: 12,
    paddingTop: 20,
    paddingBottom: 24,
  },
  checkInCard: {
    width: '100%',
    padding: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
  },
});
