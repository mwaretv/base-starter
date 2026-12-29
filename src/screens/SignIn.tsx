/** Sign in with email and password, or make an account when the app offers sign-up. */
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text } from 'react-native';
import { type AppFile, type Session, offersSignUp, signIn } from '../api';
import { Button, ErrorText, Field, Screen, styles } from '../ui';
import SignUp from './SignUp';

export default function SignIn({ app, notice, onSignedIn }: { app: AppFile; notice: string | null; onSignedIn: (session: Session) => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (mode === 'signup') return <SignUp app={app} onSignedIn={onSignedIn} onCancel={() => setMode('signin')} />;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await signIn(app, email, password));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{app.branding.name}</Text>
          <Text style={styles.dim}>Sign in to watch.</Text>
          {notice && <Text style={styles.dim}>{notice}</Text>}
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
          <ErrorText message={error} />
          <Button label="Sign in" onPress={submit} busy={busy} disabled={!email.trim() || !password} />
          {offersSignUp(app) && (
            <Pressable accessibilityRole="button" onPress={() => setMode('signup')}>
              <Text style={styles.link}>No account yet? Create one</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
