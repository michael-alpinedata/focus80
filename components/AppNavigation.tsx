import { Pressable, StyleSheet, Text, View } from 'react-native';

export type NavTab =
  | 'home'
  | 'projects'
  | 'dashboard'
  | 'assistant'
  | 'settings';

export interface NavItem {
  id: NavTab;
  label: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Accueil' },
  { id: 'projects', label: 'Projets' },
  { id: 'dashboard', label: 'Tableau de bord' },
  { id: 'assistant', label: 'Assistant IA' },
  { id: 'settings', label: 'Réglages' },
];

interface AppNavigationProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export default function AppNavigation({
  activeTab,
  onSelectTab,
}: AppNavigationProps) {
  return (
    <View
      accessibilityLabel="Navigation principale"
      accessibilityRole="tablist"
      style={styles.bar}
    >
      <View style={styles.barInner}>
        {NAV_ITEMS.map((item) => {
          const selected = activeTab === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityLabel={item.label}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onSelectTab(item.id)}
              style={[styles.tab, selected && styles.selectedTab]}
            >
              <Text style={[styles.tabText, selected && styles.selectedTabText]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
    borderColor: '#DCE5DC',
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    paddingHorizontal: 12,
    shadowColor: '#132A1E',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -2 },
    elevation: 4,
  },
  barInner: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  tab: {
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#F6FAF7',
    borderWidth: 1,
    borderColor: '#E1EAE2',
  },
  selectedTab: {
    backgroundColor: '#1B4D3E',
    borderColor: '#1B4D3E',
  },
  tabText: {
    fontSize: 13,
    color: '#1B4D3E',
    fontWeight: '600',
  },
  selectedTabText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
