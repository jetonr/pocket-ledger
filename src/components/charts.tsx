import { Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from 'react-native-svg';
import { categoryOf } from '@/lib/categories';
import { money, shortMoney } from '@/lib/format';
import { useTheme } from '@/lib/theme';

function niceStep(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Cumulative spending through the month against an even budget pace. */
export function PaceChart({ daily, days, dayNow, budget, currency }: {
  daily: number[]; days: number; dayNow: number; budget: number; currency: string;
}) {
  const t = useTheme();
  const W = 600, H = 200, L = 46, R = 12, T = 12, B = 24;
  const iw = W - L - R, ih = H - T - B;
  const cum = [0];
  for (let d = 1; d <= days; d++) cum[d] = cum[d - 1] + (daily[d] ?? 0);
  const maxV = Math.max(budget, cum[days], 10);
  const step = niceStep(maxV / 4);
  const top = Math.ceil(maxV / step) * step;
  const x = (d: number) => L + (d / days) * iw;
  const y = (v: number) => T + ih - (v / top) * ih;
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  let pts = `${x(0)},${y(0)}`;
  for (let d = 1; d <= dayNow; d++) pts += ` ${x(d)},${y(cum[d])}`;

  return (
    <View style={{ width: '100%', aspectRatio: W / H }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        {ticks.map((v) => (
          <Line key={`g${v}`} x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={t.line} strokeWidth={1} />
        ))}
        {ticks.map((v) => (
          <SvgText fontFamily="Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" key={`l${v}`} x={L - 6} y={y(v) + 4} fontSize={12} fill={t.muted} textAnchor="end">
            {shortMoney(v, currency)}
          </SvgText>
        ))}
        {[1, 10, 20, days].map((d) => (
          <SvgText fontFamily="Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" key={`d${d}`} x={x(d)} y={H - 6} fontSize={12} fill={t.muted} textAnchor="middle">{d}</SvgText>
        ))}
        {budget > 0 && (
          <Line x1={x(0)} y1={y(0)} x2={x(days)} y2={y(budget)} stroke={t.muted} strokeDasharray="5 5" strokeWidth={1.5} />
        )}
        {dayNow > 0 && (
          <>
            <Polygon points={`${pts} ${x(dayNow)},${y(0)}`} fill={t.accent} fillOpacity={0.12} />
            <Polyline points={pts} fill="none" stroke={t.accent} strokeWidth={2.5} strokeLinejoin="round" />
            <Circle cx={x(dayNow)} cy={y(cum[dayNow])} r={5} fill={t.accent} stroke={t.surface} strokeWidth={2} />
          </>
        )}
      </Svg>
    </View>
  );
}

/** Spending split by category. */
export function Donut({ byCategory, currency }: { byCategory: Record<string, number>; currency: string }) {
  const t = useTheme();
  const items = Object.entries(byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = items.reduce((a, [, v]) => a + v, 0);
  const R = 52, C = 2 * Math.PI * R;
  let off = 0;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
      <Svg width={150} height={150} viewBox="0 0 150 150">
        {items.map(([k, v]) => {
          const len = (v / total) * C;
          const c = categoryOf(k);
          const el = (
            <Circle key={k} r={R} cx={75} cy={75} fill="none" stroke={t.dark ? c.dark : c.light} strokeWidth={20}
              strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-off} rotation={-90} origin="75, 75" />
          );
          off += len;
          return el;
        })}
        <SvgText fontFamily="Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" x={75} y={72} fontSize={11} fill={t.muted} textAnchor="middle">Spent</SvgText>
        <SvgText fontFamily="Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" x={75} y={91} fontSize={17} fontWeight="700" fill={t.fg} textAnchor="middle">{shortMoney(total, currency)}</SvgText>
      </Svg>
      <View style={{ flex: 1, minWidth: 180, gap: 6 }}>
        {items.slice(0, 7).map(([k, v]) => {
          const c = categoryOf(k);
          return (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: t.dark ? c.dark : c.light }} />
              <Text style={{ color: t.fg, fontSize: 13, flex: 1 }} numberOfLines={1}>{c.name}</Text>
              <Text style={{ color: t.muted, fontSize: 13 }}>{Math.round((v / total) * 100)}% · {money(v, currency, 0)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
