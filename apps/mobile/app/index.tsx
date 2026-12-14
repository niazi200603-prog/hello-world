import { SafeAreaView, StyleSheet, Text, View } from 'react-native';

export default function MobileHomeScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.badge}>YOUR WORLD. YOUR WORDS.</Text>
        <Text style={styles.title}>HELLO WORLD</Text>
        <Text style={styles.subtitle}>
          Global Language Exchange Mobile App (iOS &amp; Android). Connect this Expo app to your
          Supabase URL and Anon Key once your web deployment is live.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a12',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#181828',
    borderRadius: 22,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  badge: {
    color: '#c4b5fd',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  title: {
    color: '#ffffff',
    fontSize: 32,
    fontWeight: '800',
    marginBottom: 12,
  },
  subtitle: {
    color: '#9896b0',
    fontSize: 15,
    lineHeight: 22,
  },
});
