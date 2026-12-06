import { Pressable, StyleSheet, Text, View } from 'react-native';

interface CheckInPromptProps {
  onCheckIn: () => void;
  onDismiss: () => void;
}

export default function CheckInPrompt({
  onCheckIn,
  onDismiss,
}: CheckInPromptProps) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={styles.container}
    >
      <Text style={styles.message}>
        Comment vous sentez-vous aujourd’hui ?
      </Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={onDismiss}
          style={styles.dismissButton}
        >
          <Text style={styles.dismissText}>Plus tard</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onCheckIn}
          style={styles.checkInButton}
        >
          <Text style={styles.checkInText}>Faire le check-in</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 680,
    marginTop: 12,
    marginHorizontal: 16,
    padding: 16,
    marginBottom: 4,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5DC',
    shadowColor: '#132A1E',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  message: {
    color: '#16231D',
    fontSize: 15,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  dismissButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CED9D1',
    backgroundColor: '#F6FAF7',
  },
  dismissText: {
    color: '#1B4D3E',
    fontSize: 14,
    fontWeight: '600',
  },
  checkInButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#1B4D3E',
  },
  checkInText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
