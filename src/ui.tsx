/** The few building blocks every screen uses. */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, text } from './theme';

export const Screen = ({ children }: { children: ReactNode }) => (
  <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
    {children}
  </SafeAreaView>
);

export const Button = ({
  label,
  onPress,
  busy = false,
  disabled = false,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  secondary?: boolean;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled: disabled || busy, busy }}
    disabled={disabled || busy}
    onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.buttonSecondary, (disabled || pressed) && styles.buttonDim]}
  >
    {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{label}</Text>}
  </Pressable>
);

export const Field = ({ label, ...input }: { label: string } & TextInputProps) => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput placeholderTextColor={colors.textDim} style={styles.input} {...input} />
  </View>
);

/** An error, as the server or the app said it. */
export const ErrorText = ({ message }: { message: string | null }) =>
  message ? (
    <Text accessibilityRole="alert" style={styles.error}>
      {message}
    </Text>
  ) : null;

export const Loading = () => (
  <View style={styles.centered}>
    <ActivityIndicator size="large" color={colors.accent} />
  </View>
);

/** A whole-screen error with a way to try again. */
export const Failure = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <View style={styles.centered}>
    <ErrorText message={message} />
    <Button label="Try again" onPress={onRetry} />
  </View>
);

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: 'stretch', justifyContent: 'center', padding: spacing.l, gap: spacing.m },
  form: { padding: spacing.l, gap: spacing.m },
  title: { color: colors.text, fontSize: text.title, fontWeight: '700' },
  heading: { color: colors.text, fontSize: text.heading, fontWeight: '600' },
  body: { color: colors.text, fontSize: text.body, lineHeight: text.body * 1.45 },
  dim: { color: colors.textDim, fontSize: text.small },
  link: { color: colors.accent, fontSize: text.body, fontWeight: '600', paddingVertical: spacing.s },
  button: {
    minHeight: 48,
    borderRadius: radius.m,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.m,
  },
  buttonSecondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  buttonDim: { opacity: 0.6 },
  buttonText: { color: colors.onAccent, fontSize: text.body, fontWeight: '600' },
  buttonTextSecondary: { color: colors.text },
  field: { gap: spacing.xs },
  label: { color: colors.textDim, fontSize: text.small },
  input: {
    minHeight: 48,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: text.body,
    paddingHorizontal: spacing.m,
  },
  error: {
    color: colors.error,
    backgroundColor: colors.errorBackground,
    borderRadius: radius.m,
    padding: spacing.m,
    fontSize: text.body,
  },
});
