/** A title's page: its picture, name and story; Play for a movie, seasons and episodes for a series. */
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { type AppFile, type Details, type Kind, type Playable, catalogueLanguage, descriptionText, imageUrl, loadDetails, titleText } from '../api';
import { colors, radius, spacing } from '../theme';
import { Button, Failure, Loading, Screen, styles } from '../ui';

const BACKDROP_SIZE = { w: 1280, h: 720 };

export default function Title({
  app,
  kind,
  id,
  onBack,
  onPlay,
}: {
  app: AppFile;
  kind: Kind;
  id: string;
  onBack: () => void;
  onPlay: (play: Playable) => void;
}) {
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seasonIndex, setSeasonIndex] = useState(0);
  const { width } = useWindowDimensions();
  const language = catalogueLanguage(app);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDetails(await loadDetails(app, kind, id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [app, kind, id]);

  useEffect(() => {
    void load();
  }, [load]);

  const backBar = (
    <Pressable accessibilityRole="button" onPress={onBack} style={{ padding: spacing.m }}>
      <Text style={styles.link}>‹ Back</Text>
    </Pressable>
  );

  if (error) {
    return (
      <Screen>
        {backBar}
        <Failure message={error} onRetry={load} />
      </Screen>
    );
  }
  if (!details) {
    return (
      <Screen>
        {backBar}
        <Loading />
      </Screen>
    );
  }

  const backdrop = imageUrl(app, kind, details.images?.background ?? details.images?.widescreen, BACKDROP_SIZE);
  const description = descriptionText(details, language);
  const seasons = [...(details.seasons ?? [])].sort((a, b) => a.number - b.number);
  const season = seasons[seasonIndex];

  return (
    <Screen>
      {backBar}
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
        {backdrop && <Image source={{ uri: backdrop }} style={{ width, height: (width * 9) / 16, backgroundColor: colors.surface }} />}
        <View style={{ padding: spacing.m, gap: spacing.m }}>
          <Text style={styles.title}>{titleText(details, language)}</Text>
          {!!details.released && <Text style={styles.dim}>{String(details.released)}</Text>}
          {description && <Text style={styles.body}>{description}</Text>}

          {kind === 'movies' && <Button label="Play" onPress={() => onPlay({ kind: 'movies', title: details })} />}

          {kind === 'series' && seasons.length === 0 && <Text style={styles.body}>No episodes yet.</Text>}
          {kind === 'series' && seasons.length > 0 && (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.s }}>
                {seasons.map((s, index) => (
                  <Pressable
                    key={s._id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: index === seasonIndex }}
                    onPress={() => setSeasonIndex(index)}
                    style={{
                      paddingVertical: spacing.s,
                      paddingHorizontal: spacing.m,
                      borderRadius: radius.l,
                      borderWidth: 1,
                      borderColor: index === seasonIndex ? colors.accent : colors.border,
                      backgroundColor: index === seasonIndex ? colors.accent : 'transparent',
                    }}
                  >
                    <Text style={styles.body}>{titleText(s, language)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {[...season.episodes]
                .sort((a, b) => a.number - b.number)
                .map((episode) => (
                  <Pressable
                    key={episode._id}
                    accessibilityRole="button"
                    onPress={() => onPlay({ kind: 'series', title: details, season, episode })}
                    style={{ padding: spacing.m, borderRadius: radius.m, backgroundColor: colors.surface, gap: spacing.xs }}
                  >
                    <Text style={styles.heading}>
                      {episode.number}. {titleText(episode, language)}
                    </Text>
                    {descriptionText(episode, language) && (
                      <Text style={styles.dim} numberOfLines={2}>
                        {descriptionText(episode, language)}
                      </Text>
                    )}
                  </Pressable>
                ))}
            </>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
