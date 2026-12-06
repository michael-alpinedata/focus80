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
    padding: 22,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    marginBottom: 16,
    shadowColor: '#132A1E',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1B4D3E',
    letterSpacing: -0.3,
  },
  body: {
    marginTop: 8,
    fontSize: 15,
    color: '#3A4D43',
    lineHeight: 22,
  },
  primaryButton: {
    minHeight: 48,
    marginTop: 16,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    minHeight: 44,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  secondaryButtonText: {
    color: '#1B4D3E',
    fontSize: 14,
    fontWeight: '600',
  },
  ghostButton: {
    minHeight: 42,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  ghostButtonText: {
    color: '#485A51',
    fontSize: 14,
    fontWeight: '600',
  },
  tipCard: {
    width: '100%',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    marginBottom: 12,
  },
  tipTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1B4D3E',
  },
  tipBody: {
    marginTop: 4,
    fontSize: 14,
    color: '#3A4D43',
    lineHeight: 20,
  },
  tipButton: {
    alignSelf: 'flex-end',
    marginTop: 8,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F6FAF7',
    borderWidth: 1,
    borderColor: '#CED9D1',
  },
  tipButtonText: {
    color: '#1B4D3E',
    fontSize: 13,
    fontWeight: '700',
  },
});
