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
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    alignItems: 'center',
    borderTopWidth: 1,
    borderColor: '#d7e2db',
    backgroundColor: '#fff',
    paddingVertical: 6,
    paddingHorizontal: 6,
    gap: 4,
  },
  tab: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  selectedTab: {
    backgroundColor: '#eaf2ed',
  },
  tabText: {
    fontSize: 13,
    color: '#444',
    fontWeight: '600',
  },
  selectedTabText: {
    color: '#1f4d3a',
    fontWeight: '700',
  },
});
