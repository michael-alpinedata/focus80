import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { supabase } from './lib/supabase';

void supabase;

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Focus80</Text>
      <Text style={styles.message}>Votre application est prête.</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    padding: 24,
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
  },
});
