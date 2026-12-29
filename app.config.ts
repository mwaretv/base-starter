import type { ConfigContext, ExpoConfig } from 'expo/config';

/** A setting the app cannot be built without; see README.md, "Your app's settings". */
const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set. Put it in .env (local) or in the repository's variables (GitHub builds); see README.md.`);
  return value;
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const packageId = required('EXPO_PUBLIC_PACKAGE_ID');
  const name = required('EXPO_PUBLIC_APP_NAME');
  // The build workflow numbers each Android build with its run number; a local build leaves it to the default.
  const versionCode = process.env.ANDROID_VERSION_CODE;
  return {
    ...config,
    name,
    slug: packageId.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    version: require('./package.json').version,
    orientation: 'default',
    userInterfaceStyle: 'dark',
    backgroundColor: '#0E1630',
    android: {
      // The app's store id. It is your app's package id on Launch; change it here if your own app
      // and the app Launch builds for you are both published in the same store.
      package: packageId,
      ...(versionCode ? { versionCode: Number(versionCode) } : {}),
    },
    ios: {
      bundleIdentifier: packageId,
      supportsTablet: true,
      infoPlist: { ITSAppUsesNonExemptEncryption: false },
    },
    plugins: ['expo-secure-store'],
  };
};
