/**
 * Makes a viewer account on the app's sign-up plan. When the service checks new emails, the
 * viewer types the code from the email first; then the new account signs in.
 */
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { type AppFile, type Session, confirmEmail, resendCode, signIn, signUp } from '../api';
import { colors, spacing } from '../theme';
import { Button, ErrorText, Field, Screen, styles } from '../ui';

export default function SignUp({ app, onSignedIn, onCancel }: { app: AppFile; onSignedIn: (session: Session) => void; onCancel: () => void }) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  /** Set once the service sent a code: the account's sign-in name. */
  const [verifying, setVerifying] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      const result = await signUp(app, { firstName, lastName, email, password });
      if (result.kind === 'verify') setVerifying(result.username);
      else onSignedIn(await signIn(app, email, password));
    });

  const confirm = () =>
    run(async () => {
      await confirmEmail(app, verifying!, code);
      onSignedIn(await signIn(app, verifying!, password));
    });

  const resend = () =>
    run(async () => {
      await resendCode(app, verifying!);
      setInfo('A new code is on its way.');
    });

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{verifying ? 'Check your email' : 'Create your account'}</Text>
          {verifying ? (
            <>
              <Text style={styles.body}>We sent a 6-digit code to {email.trim()}. Type it here to finish.</Text>
              <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} />
              <ErrorText message={error} />
              {info && <Text style={styles.dim}>{info}</Text>}
              <Button label="Confirm" onPress={confirm} busy={busy} disabled={code.replace(/\D/g, '').length !== 6} />
              <Button label="Send a new code" onPress={resend} disabled={busy} secondary />
            </>
          ) : (
            <>
              <Field label="First name" value={firstName} onChangeText={setFirstName} autoComplete="given-name" textContentType="givenName" />
              <Field label="Last name" value={lastName} onChangeText={setLastName} autoComplete="family-name" textContentType="familyName" />
              <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
              <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.m }}>
                <Switch value={terms} onValueChange={setTerms} trackColor={{ true: colors.accent, false: colors.border }} accessibilityLabel="I accept the terms of use" />
                <Text style={[styles.body, { flex: 1 }]}>I accept the terms of use</Text>
              </View>
              <ErrorText message={error} />
              <Button label="Create account" onPress={create} busy={busy} disabled={!terms || !firstName.trim() || !lastName.trim() || !email.trim() || !password} />
            </>
          )}
          <Pressable accessibilityRole="button" onPress={onCancel}>
            <Text style={styles.link}>I have an account: sign in</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
