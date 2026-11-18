import { useColorScheme } from 'react-native';

const light = {
  bg: '#f3f5f2', surface: '#ffffff', surface2: '#eaeee9', fg: '#18201c', muted: '#5f6b64', line: '#dde3dd',
  accent: '#1f5c47', accentFg: '#ffffff', accentSoft: '#dcebe3',
  good: '#2d7a4f', warn: '#b7791f', bad: '#c2410c',
};
const dark: typeof light = {
  bg: '#0f1412', surface: '#171e1b', surface2: '#1f2824', fg: '#e6ece8', muted: '#97a39c', line: '#2a342f',
  accent: '#7fd3a8', accentFg: '#0d1a14', accentSoft: '#1f3a2e',
  good: '#6fcf97', warn: '#e5b450', bad: '#f08a5d',
};

export type Theme = typeof light & { dark: boolean };

export function useTheme(): Theme {
  const scheme = useColorScheme();
  return scheme === 'dark' ? { ...dark, dark: true } : { ...light, dark: false };
}
