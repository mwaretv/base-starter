/**
 * The app: reads your app file, picks up the viewer's session, and shows one screen at a time.
 *
 * Screens are a plain stack kept in React state: Home at the bottom, then a title's page, then
 * its player. The Android back button and each screen's Back go one screen down.
 */
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { type AppFile, type Kind, type Playable, type Session, loadAppFile, restoreSession, signOut } from './api';
import { Failure, Loading, Screen, styles } from './ui';
import SignIn from './screens/SignIn';
import Home from './screens/Home';
import Title from './screens/Title';
import Player from './screens/Player';

type Route = { name: 'home' } | { name: 'title'; kind: Kind; id: string } | { name: 'player'; play: Playable };

export default function App() {
  const [app, setApp] = useState<AppFile | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  /** undefined while it is being looked up; null when nobody is signed in on this device. */
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  /** Shown on the sign-in screen: why the viewer is there again. */
  const [notice, setNotice] = useState<string | null>(null);

  const boot = useCallback(async () => {
    setBootError(null);
    try {
      const file = await loadAppFile();
      setApp(file);
      if (file.service_status === 'paused') return;
      setSession(await restoreSession());
    } catch (error) {
      setBootError((error as Error).message);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  const push = (route: Route) => setStack((routes) => [...routes, route]);
  const back = useCallback(() => setStack((routes) => (routes.length > 1 ? routes.slice(0, -1) : routes)), []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length <= 1) return false;
      back();
      return true;
    });
    return () => subscription.remove();
  }, [stack.length, back]);

  const endSession = useCallback((message: string | null) => {
    setSession(null);
    setStack([{ name: 'home' }]);
    setNotice(message);
  }, []);

  const onSignOut = async () => endSession(await signOut());

  const route = stack[stack.length - 1];

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {bootError ? (
        <Screen>
          <Failure message={bootError} onRetry={boot} />
        </Screen>
      ) : !app ? (
        <Screen>
          <Loading />
        </Screen>
      ) : app.service_status === 'paused' ? (
        <Screen>
          <View style={styles.centered}>
            <Text style={[styles.heading, { textAlign: 'center' }]}>{app.branding.name} is paused for now. Please come back later.</Text>
          </View>
        </Screen>
      ) : session === undefined ? (
        <Screen>
          <Loading />
        </Screen>
      ) : session === null ? (
        <SignIn
          app={app}
          notice={notice}
          onSignedIn={(next) => {
            setNotice(null);
            setSession(next);
          }}
        />
      ) : route.name === 'home' ? (
        <Home app={app} session={session} onOpen={(kind, id) => push({ name: 'title', kind, id })} onSignOut={onSignOut} />
      ) : route.name === 'title' ? (
        <Title app={app} kind={route.kind} id={route.id} onBack={back} onPlay={(play) => push({ name: 'player', play })} />
      ) : (
        <Player play={route.play} onBack={back} onSessionEnded={() => endSession('Your session has ended. Sign in again.')} />
      )}
    </SafeAreaProvider>
  );
}
