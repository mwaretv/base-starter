/**
 * The player: asks for the viewer's playback address, then plays it with the platform's own
 * controls. When playback stops on an error, Try again asks for a fresh address and goes on
 * from where it stopped.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useEventListener } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { type Playable, SessionEndedError, playbackUrl } from '../api';
import { spacing } from '../theme';
import { Failure, Loading, Screen, styles } from '../ui';

export default function Player({ play, onBack, onSessionEnded }: { play: Playable; onBack: () => void; onSessionEnded: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Seconds to go on from after an error. */
  const resumeAt = useRef(0);
  // Read when needed, so a new callback from the parent does not ask for the address again.
  const sessionEnded = useRef(onSessionEnded);
  sessionEnded.current = onSessionEnded;

  const resolve = useCallback(async () => {
    setError(null);
    setUrl(null);
    try {
      setUrl(await playbackUrl(play));
    } catch (e) {
      if (e instanceof SessionEndedError) sessionEnded.current();
      else setError((e as Error).message);
    }
  }, [play]);

  useEffect(() => {
    void resolve();
  }, [resolve]);

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={onBack} style={{ padding: spacing.m }}>
        <Text style={styles.link}>‹ Back</Text>
      </Pressable>
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        {error ? (
          <Failure message={error} onRetry={resolve} />
        ) : !url ? (
          <Loading />
        ) : (
          <Video
            key={url}
            url={url}
            startAt={resumeAt.current}
            onFailed={(message, at) => {
              resumeAt.current = at;
              setError(message);
            }}
          />
        )}
      </View>
    </Screen>
  );
}

function Video({ url, startAt, onFailed }: { url: string; startAt: number; onFailed: (message: string, at: number) => void }) {
  const player = useVideoPlayer({ uri: url, contentType: 'hls' }, (p) => p.play());
  const started = useRef(false);

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'readyToPlay' && !started.current) {
      started.current = true;
      if (startAt > 0) player.currentTime = startAt;
    }
    if (status === 'error') onFailed(error?.message ? `The video stopped: ${error.message}` : 'The video stopped on an error.', player.currentTime);
  });

  return (
    <VideoView
      player={player}
      style={{ flex: 1, backgroundColor: '#000000' }}
      contentFit="contain"
      nativeControls
      fullscreenOptions={{ enable: true }}
    />
  );
}
