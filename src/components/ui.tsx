import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { categoryOf, initials } from '@/lib/categories';
import { useTheme } from '@/lib/theme';

export function Screen({ children, scroll = true, refreshControl }: {
  children: ReactNode; scroll?: boolean; refreshControl?: React.ReactElement<any>;
}) {
  const t = useTheme();
  const inner = <View style={styles.inner}>{children}</View>;
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: t.bg }}>
      {scroll
        ? <ScrollView contentContainerStyle={styles.scroll} refreshControl={refreshControl}
            keyboardShouldPersistTaps="handled">{inner}</ScrollView>
        : inner}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.line }, style]}>{children}</View>;
}

export function H2({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.h2row}>
      <Text style={[styles.h2, { color: t.fg }]}>{children}</Text>
      {right ? <Text style={{ color: t.muted, fontSize: 13 }}>{right}</Text> : null}
    </View>
  );
}

export function Label({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.label, { color: t.muted }]}>{children}</Text>;
}

export function Button({ title, onPress, kind = 'primary', loading, disabled, style }: {
  title: string; onPress: () => void; kind?: 'primary' | 'plain' | 'danger';
  loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'danger' ? 'transparent' : t.surface2;
  const fg = kind === 'primary' ? t.accentFg : kind === 'danger' ? t.bad : t.fg;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, opacity: pressed || disabled ? 0.7 : 1 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 0 }}>
      {label ? <Label>{label}</Label> : null}
      <TextInput placeholderTextColor={t.muted} {...props}
        style={[styles.input, { backgroundColor: t.bg, borderColor: t.line, color: t.fg }, props.style]} />
    </View>
  );
}

export function CategoryDot({ id, size = 32 }: { id: string; size?: number }) {
  const t = useTheme();
  const c = categoryOf(id);
  return (
    <View style={{
      width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center',
      backgroundColor: t.dark ? c.dark : c.light,
    }}>
      <Text style={{ color: t.dark ? '#0d1a14' : '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials(id)}</Text>
    </View>
  );
}

export function Bar({ pct, color }: { pct: number; color: string }) {
  const t = useTheme();
  return (
    <View style={{ height: 6, borderRadius: 6, backgroundColor: t.surface2, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color, borderRadius: 6 }} />
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.notice, { borderColor: t.warn, backgroundColor: t.surface }]}>
      <Text style={{ color: t.fg, fontSize: 13 }}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 720, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 110, gap: 14 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 10 },
  h2row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  h2: { fontSize: 17, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  btn: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 15, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  notice: { borderWidth: 1, borderRadius: 10, padding: 12 },
});
