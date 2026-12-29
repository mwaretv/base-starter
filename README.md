# Your MwareTV Launch app

A small, readable TypeScript app for Android and iOS that plays your MwareTV Launch catalogue. It is
yours to change: start from it, keep what you need, and build your own app on top.

What it does:

- **Sign in** with email and password. When your app offers sign-up, viewers can also **create an
  account** (with the email code check, when your service asks for one).
- **Home**: one row per category of the movies and series the viewer's plan holds.
- **Title page**: picture, name and story; Play for a movie, seasons and episodes for a series.
- **Player**: plays the title's stream with the viewer's own playback token, with the platform's
  own controls and full screen.
- **Sign out**.

It reads the same published files and calls the same services as the apps MwareTV Launch builds for
you, so it needs nothing new on the server and shows exactly what your viewers can watch.

## Run it on your computer

You need Node 22, and for Android the Android SDK with a device or emulator (for iOS: a Mac with
Xcode).

```sh
npm install                # once; commit the package-lock.json it makes
npx expo install --check   # lines the native packages up with the app framework's version
cp .env.example .env       # then fill in the two values, see below
npx expo run:android       # or: npx expo run:ios
```

`run:android` / `run:ios` makes a development build of the app and starts it with live reload.
After a change to `app.config.ts` or to the packages, run it again.

## Your app's settings

Two values tell the app which of your apps it is. Put them in `.env` on your computer, and as
**repository variables** on GitHub (Settings > Secrets and variables > Actions > Variables) for
the builds:

| Name | What it is |
| --- | --- |
| `EXPO_PUBLIC_PACKAGE_ID` | The package id of your app on MwareTV Launch: **Apps > Design apps**, shown under the app's name (for example `com.yourcompany.launch`). The app reads your published app file by this id. It is also the app's store id (see `app.config.ts`). |
| `EXPO_PUBLIC_APP_NAME` | The name viewers see under the app icon. |

These values are built into the app and are not secret. The app has no key of its own: everything
it reads is either published for your apps or the signed-in viewer's own.

Publish your app on Launch (Design apps) at least once before you run this app: until then there is
no app file to read, and the app says so.

## How it works

Everything that talks to the network is in [`src/api.ts`](src/api.ts), with the addresses at the
top of the file:

| Step | What the app reads or sends |
| --- | --- |
| Your app file | `app.json` of your package id: your account, deployment and service, where their files are, and whether sign-up is offered |
| Sign in | the sign-in service's `/auth/login` opens the viewer's session on this device |
| Stay signed in | `/auth/refresh` renews it; the refresh token is kept in the device's secure storage |
| Sign out | `/auth/logout` |
| Sign up | the apps service's `/register/register`, then `/register/verify` (and `/register/resend`) for the email code |
| The viewer's plan | `products/<id>_product.json` of your service, for the plan and each add-on the viewer holds |
| Home rows | `movies/bundles/<id>_bundle_v3.json` and `series/bundles/<id>_bundle_v3.json` of every bundle in those plans |
| Title page | `movies/details/<id>_details.json` or `series/details/<id>_details.json` |
| Pictures | through the image resizer, at fixed sizes |
| Play | the sign-in service's playback token call, with the viewer's access token: the stream's address with a token on it |

Anything the app cannot use is shown on the screen as the server or the app said it, with a way
to try again. There is no made-up content anywhere: an empty catalogue shows as empty.

## Builds and signing

[`.github/workflows/build.yml`](.github/workflows/build.yml) builds the Android app on every push
(and when you start it by hand under **Actions**): a signed `.apk` and `.aab`, kept as the run's
artifact for 30 days. The `.aab` is the one you upload to the store; the `.apk` installs directly
on a device.

MwareTV Launch writes these **repository secrets** for you; you never type them into GitHub:

| Secret | Where it comes from |
| --- | --- |
| `ANDROID_KEYSTORE_B64`, `ANDROID_STORE_PASSWORD`, `ANDROID_STORE_KEY_ALIAS`, `ANDROID_STORE_KEY_PASSWORD` | Your own Android signing key. Add it on Launch under **Apps > Own apps > Signing keys**; Launch seals it straight into this repository's secrets and keeps no copy. The build stops with a clear message until it is there. |
| `MWARE_SERVICE_KEY` | Your account's service key, written when the repository was connected. It reads your library through MwareTV's Content and Curation APIs (titles, bundles, lists). This app and its workflow do not use it; it is there for build steps of your own. Keep it in the secrets: never put it in the app's code or in an `EXPO_PUBLIC_` value, because everything in the app can be read by anyone who has the app. |
| `ROKU_SIGNING_PASSWORD` | For a Roku app of your own; this app has none. |

**Device tests.** When a run on the branch you picked on Launch ends well, Launch tests every `.apk`
in the run's artifacts on real devices and shows the results under **Apps > Own apps**. With
**Release only when device tests pass** on, the commit carries the **MwareTV device tests** check:
make your release job require it, and it waits for the tests.

**Version numbers.** The version name is `version` in `package.json`. The Android version code is
the workflow's run number, so every build is higher than the one before.

**iOS** builds are not in the workflow, because they are signed with your own Apple certificate
and provisioning profile. Build on a Mac with `npx expo run:ios --configuration Release`, or add a
macOS job to the workflow that installs your certificate and profile from your own repository
secrets, runs `npx expo prebuild --platform ios`, and archives the app.

## Change the look

- Colours, spacing, rounding and text sizes: [`src/theme.ts`](src/theme.ts). The screens read
  nothing else for their look.
- The shared building blocks (buttons, fields, errors): [`src/ui.tsx`](src/ui.tsx).
- Each screen: [`src/screens/`](src/screens) (`SignIn`, `SignUp`, `Home`, `Title`, `Player`).
- The app icon and splash screen: add `icon` and `splash` to [`app.config.ts`](app.config.ts).

## What this starter leaves out

To stay small, it plays movies and series only. It does not include:

- titles published only with DRM, titles from partner channels, live channels, downloads or casting
  (the app says so when a viewer opens one);
- buying or renting: a title sold on its own plays once the viewer bought or rented it elsewhere,
  for example on your website;
- profiles, watch history and favourites.

## Project layout

```
index.ts               starts the app
app.config.ts          the app's name, store ids and version, from your settings
src/App.tsx            loads your app file and the session, and shows one screen at a time
src/api.ts             every network call
src/theme.ts           the look
src/ui.tsx             buttons, fields, errors
src/screens/           SignIn, SignUp, Home, Title, Player
.github/workflows/     the Android build
```
