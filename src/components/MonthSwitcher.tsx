import { Pressable, Text, View } from 'react-native';
import { monthLabel, shiftMonth } from '@/lib/format';
import { useData } from '@/lib/data';
import { useTheme } from '@/lib/theme';

export function MonthSwitcher() {
  const t = useTheme();
  const { month, setMonth } = useData();
  const arrow = (label: string, k: number) => (
    <Pressable accessibilityLabel={k < 0 ? 'Previous month' : 'Next month'} onPress={() => setMonth(shiftMonth(month, k))}
      style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: t.fg, fontSize: 20 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderWidth: 1, borderColor: t.line,
      backgroundColor: t.surface, borderRadius: 999, padding: 2,
    }}>
      {arrow('‹', -1)}
      <Text style={{ color: t.fg, fontWeight: '600', minWidth: 130, textAlign: 'center' }}>{monthLabel(month)}</Text>
      {arrow('›', 1)}
    </View>
  );
}
