import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ProgressiveTipId } from '../lib/onboarding';

interface OnboardingGuideProps {
  onStartGuidedProject: () => void;
  onStartManualProject: () => void;
  onDefer: () => void;
}

export function OnboardingGuide({
  onStartGuidedProject,
  onStartManualProject,
  onDefer,
}: OnboardingGuideProps) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Bienvenue sur Focus80</Text>
      <Text style={styles.body}>
        Commençons simplement : décrivez votre premier projet avec vos propres mots. Vos domaines de vie sont déjà prêts et modifiables plus tard.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onStartGuidedProject}
        style={styles.primaryButton}
      >
        <Text style={styles.primaryButtonText}>
          Créer mon premier projet avec l’IA
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={onStartManualProject}
        style={styles.secondaryButton}
      >
        <Text style={styles.secondaryButtonText}>
          Créer un projet manuellement
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={onDefer}
        style={styles.ghostButton}
      >
        <Text style={styles.ghostButtonText}>
          Explorer l’application d’abord (plus tard)
        </Text>
      </Pressable>
    </View>
  );
}

const TIP_COPY: Record<ProgressiveTipId, { title: string; body: string }> = {
  check_in: {
    title: 'Repère : Check-in énergie',
    body: 'Indiquez votre énergie du moment quand vous le souhaitez : Focus80 adapte la durée et le rythme sans jamais vous bloquer.',
  },
  roadmap_next_action: {
    title: 'Repère : Une seule prochaine action',
    body: 'Votre feuille de route montre les grandes étapes, mais une seule action concrète à la fois pour éviter la surcharge.',
  },
  validation_80: {
    title: 'Repère : Principe 80 %',
    body: 'Dès que le résultat remplit l’objectif à 80 %, vous pouvez valider définitivement sans viser la perfection.',
  },
  quick_idea: {
    title: 'Repère : Capture rapide d’idées',
    body: 'Pendant une session, notez vos idées au fil de l’eau : elles seront triées calmement plus tard sans couper votre élan.',
  },
};

interface ProgressiveTipBannerProps {
  tipId: ProgressiveTipId;
  onDismiss: (tipId: ProgressiveTipId) => void;
}

export function ProgressiveTipBanner({
  tipId,
  onDismiss,
}: ProgressiveTipBannerProps) {
  const copy = TIP_COPY[tipId];
  return (
    <View style={styles.tipCard}>
      <Text style={styles.tipTitle}>{copy.title}</Text>
      <Text style={styles.tipBody}>{copy.body}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => onDismiss(tipId)}
        style={styles.tipButton}
      >
        <Text style={styles.tipButtonText}>Compris</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbdccf',
    backgroundColor: '#f4f9f5',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1f4d3a',
  },
  body: {
    marginTop: 8,
    fontSize: 15,
    color: '#333',
    lineHeight: 21,
  },
  primaryButton: {
    minHeight: 46,
    marginTop: 14,
    borderRadius: 6,
    backgroundColor: '#1f4d3a',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    minHeight: 44,
    marginTop: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#1f4d3a',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  secondaryButtonText: {
    color: '#1f4d3a',
    fontSize: 15,
    fontWeight: '600',
  },
  ghostButton: {
    minHeight: 40,
    marginTop: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ghostButtonText: {
    color: '#4f5d56',
    fontSize: 14,
    fontWeight: '600',
  },
  tipCard: {
    width: '100%',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d7e2db',
    backgroundColor: '#f8fbf9',
    marginBottom: 10,
  },
  tipTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f4d3a',
  },
  tipBody: {
    marginTop: 4,
    fontSize: 14,
    color: '#444',
  },
  tipButton: {
    alignSelf: 'flex-end',
    marginTop: 6,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  tipButtonText: {
    color: '#1f4d3a',
    fontSize: 14,
    fontWeight: '600',
  },
});
