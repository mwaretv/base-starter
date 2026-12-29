/** Home: one rail per category of the movies and series the viewer's plan holds. */
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, Text, View } from 'react-native';
import { type AppFile, type Kind, type Rail, type Session, type Tile, catalogueLanguage, imageUrl, loadCatalogue, titleText } from '../api';
import { colors, poster, radius, spacing } from '../theme';
import { Button, Failure, Loading, Screen, styles } from '../ui';

const POSTER_SIZE = { w: 256, h: 384 };

export default function Home({
  app,
  session,
  onOpen,
  onSignOut,
}: {
  app: AppFile;
  session: Session;
  onOpen: (kind: Kind, id: string) => void;
  onSignOut: () => void;
}) {
  const [rails, setRails] = useState<Rail[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const language = catalogueLanguage(app);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRails(await loadCatalogue(app, session.account));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [app, session.account]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.m, padding: spacing.m }}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{app.branding.name}</Text>
        <Text style={styles.dim}>Hi {session.account.customer.first_name}</Text>
      </View>
      <View style={{ width: 120 }}>
        <Button label="Sign out" onPress={onSignOut} secondary />
      </View>
    </View>
  );

  const tile = (item: Tile) => {
    const uri = imageUrl(app, item.kind, item.images?.poster, POSTER_SIZE);
    const name = titleText(item, language);
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={() => onOpen(item.kind, item._id)} style={{ width: poster.width, gap: spacing.xs }}>
        {uri ? (
          <Image source={{ uri }} style={{ width: poster.width, height: poster.height, borderRadius: radius.m, backgroundColor: colors.surface }} />
        ) : (
          <View style={{ width: poster.width, height: poster.height, borderRadius: radius.m, backgroundColor: colors.surface, justifyContent: 'flex-end', padding: spacing.s }}>
            <Text style={styles.body}>{name}</Text>
          </View>
        )}
        <Text style={styles.dim} numberOfLines={1}>
          {name}
        </Text>
      </Pressable>
    );
  };

  return (
    <Screen>
      {error ? (
        <>
          {header}
          <Failure message={error} onRetry={load} />
        </>
      ) : !rails ? (
        <>
          {header}
          <Loading />
        </>
      ) : (
        <FlatList
          data={rails}
          keyExtractor={(rail) => rail.key}
          ListHeaderComponent={header}
          ListEmptyComponent={<Text style={[styles.body, { padding: spacing.m }]}>Nothing to watch yet.</Text>}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
          contentContainerStyle={{ paddingBottom: spacing.xl }}
          renderItem={({ item: rail }) => (
            <View style={{ gap: spacing.s, marginBottom: spacing.l }}>
              <Text style={[styles.heading, { paddingHorizontal: spacing.m }]}>{rail.title}</Text>
              <FlatList
                horizontal
                data={rail.tiles}
                keyExtractor={(item) => `${item.kind}:${item._id}`}
                renderItem={({ item }) => tile(item)}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: spacing.m, paddingHorizontal: spacing.m }}
              />
            </View>
          )}
        />
      )}
    </Screen>
  );
}
