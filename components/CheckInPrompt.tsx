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
    elevation: 3,
    padding: 14,
    marginBottom: 12,
    borderRadius: 8,
    backgroundColor: '#f2f7f3',
    borderWidth: 1,
    borderColor: '#cbdccf',
  },
  message: {
    color: '#222',
    fontSize: 15,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  dismissButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  dismissText: {
    color: '#1f4d3a',
    fontSize: 14,
  },
  checkInButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: '#1f4d3a',
  },
  checkInText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});
