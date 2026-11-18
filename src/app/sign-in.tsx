import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field, Screen } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

export default function SignIn() {
  const t = useTheme();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);

  async function submit() {
    setMessage(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setMessage({ text: 'Enter a valid email address.', bad: true });
    if (password.length < 8) return setMessage({ text: 'Use a password of at least 8 characters.', bad: true });
    setBusy(true);
    const creds = { email: email.trim(), password };
    const { data, error } = mode === 'in'
      ? await supabase.auth.signInWithPassword(creds)
      : await supabase.auth.signUp(creds);
    setBusy(false);
    if (error) return setMessage({ text: error.message, bad: true });
    if (mode === 'up' && !data.session) {
      setMessage({ text: 'Check your email and tap the confirmation link, then sign in.', bad: false });
      setMode('in');
    }
  }

  return (
    <Screen>
      <View style={{ gap: 6, marginTop: 40 }}>
        <Text style={{ color: t.fg, fontSize: 30, fontWeight: '800' }}>Pocket Ledger</Text>
        <Text style={{ color: t.muted, fontSize: 15 }}>
          Track every euro. Snap a receipt and the details fill in for you.
        </Text>
      </View>
      <Card>
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email"
          keyboardType="email-address" placeholder="you@example.com" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'} onSubmitEditing={submit} />
        {message && <Text style={{ color: message.bad ? t.bad : t.good }}>{message.text}</Text>}
        <Button title={mode === 'in' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} />
        <Button kind="plain" title={mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
          onPress={() => { setMode(mode === 'in' ? 'up' : 'in'); setMessage(null); }} />
      </Card>
    </Screen>
  );
}
