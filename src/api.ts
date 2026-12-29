/**
 * Every call the app makes, in one place.
 *
 * The app needs no key of its own. What it reads is public or the viewer's own:
 *  - the app file (`app.json`) of your app, by its package id: which account, deployment and
 *    service it belongs to and where their files are;
 *  - the catalogue files your account publishes: the viewer's plan, its bundles, each title's
 *    details;
 *  - the viewer's own session (sign in, sign up, sign out) and a playback token per play, from
 *    the sign-in service.
 *
 * These are the same files and services MwareTV's own apps use, so nothing here needs anything
 * new on the server. An answer the app cannot use is thrown as an `Error` whose message the
 * screens show as it is.
 */
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/* ─── Addresses ────────────────────────────────────────────────────────── */

/** Where every app file is published, one folder per package id. */
const APP_FILES = 'https://cloudtv.akamaized.net/donotremove/tvms/domains';
/** The sign-in service: sessions and playback tokens. */
const AUTH_API = 'https://auth.tvms.io/api/v2';
/** The apps service: sign-up and its email check. */
const APPS_API = 'https://app.tvms.io/api/v2';
/** Where the catalogue files of every account are served. */
const CONTENT_CDN = 'https://appcloud.akamaized.net';
/** Sizes and converts catalogue images. */
const IMAGE_RESIZER = 'https://resizer.akamaized.net';
/** Answers the country the device is in (sign-up, and bundles limited to some countries). */
const LOCATION_LOOKUP = 'https://cloudtv.akamaized.net/location.php';

/** Your app's package id, from `.env` / the repository's variables (see README.md). */
export const PACKAGE_ID = process.env.EXPO_PUBLIC_PACKAGE_ID ?? '';

/** How long any one request may take before it counts as failed. */
const REQUEST_TIMEOUT_MS = 20_000;

/* ─── Small helpers ────────────────────────────────────────────────────── */

const request = async (url: string, init?: RequestInit): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    const what = new URL(url).host;
    throw new Error(controller.signal.aborted ? `${what} did not answer in time.` : `${what} could not be reached. Check the connection.`);
  } finally {
    clearTimeout(timer);
  }
};

/** The JSON body of an answer, or undefined when it has none. */
const jsonOf = async (response: Response): Promise<any> => {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
};

/** A published file; a missing or unreadable one is an error naming it. */
const readFile = async <T>(url: string, what: string): Promise<T> => {
  const response = await request(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${what} could not be read (${response.status}).`);
  const json = await jsonOf(response);
  if (json === undefined) throw new Error(`${what} is not readable JSON.`);
  return json as T;
};

const postJson = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  request(url, {
    method: 'POST',
    headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

/** The sign-in service takes the account fields base64-encoded (UTF-8). */
const encodeField = (value: string): string => {
  let binary = '';
  new TextEncoder().encode(value).forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
};

/* ─── The app file ─────────────────────────────────────────────────────── */

interface StorageBucket {
  region: string;
  bucketName?: string;
  availabilityZoneId?: string;
}

/** The parts of your app file (`app.json`) this app reads. An empty bucket is published as `[]`. */
export interface AppFile {
  client: string;
  deployment: string;
  branding: { name: string; packageid: string; service: string };
  storage: {
    deployment: StorageBucket | [];
    service: StorageBucket | [];
    profiles?: StorageBucket | [];
  };
  settings: {
    enable_register?: boolean;
    register_cart?: { id: string; name: string };
    languages?: { code: string; name: string }[];
  };
  /** `paused` while the account is paused: the app then shows only that it is paused. */
  service_status?: 'active' | 'paused';
}

const bucketOf = (bucket: StorageBucket | [] | undefined): StorageBucket | undefined =>
  bucket && !Array.isArray(bucket) && bucket.region ? bucket : undefined;

/** Reads your app file. Throws when it is not published or misses what the app needs. */
export const loadAppFile = async (): Promise<AppFile> => {
  if (!PACKAGE_ID) throw new Error('EXPO_PUBLIC_PACKAGE_ID is not set. See README.md, "Your app\'s settings".');
  const app = await readFile<AppFile>(`${APP_FILES}/${PACKAGE_ID}/app.json`, `The app file of ${PACKAGE_ID}`);
  if (!app.client || !app.deployment || !app.branding?.service) {
    throw new Error(`The app file of ${PACKAGE_ID} names no account, deployment or service.`);
  }
  if (!bucketOf(app.storage?.deployment) || !bucketOf(app.storage?.service)) {
    throw new Error(`The app file of ${PACKAGE_ID} names no storage for the catalogue.`);
  }
  return app;
};

/** Whether the app offers viewers to make an account: the same rule as MwareTV's apps. */
export const offersSignUp = (app: AppFile): boolean =>
  app.settings?.enable_register === true && !!app.settings.register_cart?.id;

/** The language the catalogue texts are shown in: the app's first language. */
export const catalogueLanguage = (app: AppFile): string | undefined => app.settings?.languages?.[0]?.name;

/** Catalogue files of the deployment (bundles, details, images) live here. */
const deploymentFolder = (app: AppFile): string =>
  `${CONTENT_CDN}/${bucketOf(app.storage.deployment)!.region}/${app.client.toLowerCase()}-${app.deployment.toLowerCase()}`;

/** Files of the service (plans) live here. */
const serviceFolder = (app: AppFile): string =>
  `${CONTENT_CDN}/${bucketOf(app.storage.service)!.region}/${app.client.toLowerCase()}-${app.deployment.toLowerCase()}-${app.branding.service.toLowerCase()}`;

/* ─── The viewer's session ─────────────────────────────────────────────── */

/** The viewer's account as the sign-in service answers it. Only the fields this app reads. */
export interface Account {
  customer: { first_name: string; last_name: string; email?: string; billing_country: string };
  status?: string;
  base_product: { product: { _id: string } | string };
  extra_products: { product?: { _id: string } | string }[];
}

interface Tokens {
  access: string;
  refresh: string;
  /** Seconds the access token lives. */
  expiresIn: number;
}

export interface Session {
  account: Account;
  tokens: Tokens;
  /** When the access token stops working (epoch ms). */
  accessUntil: number;
}

const DEVICE_ID_KEY = 'device-id';
const REFRESH_KEY = 'refresh-token';

/** Refresh the access token this long before it ends. */
const ACCESS_MARGIN_MS = 30_000;

const validTokens = (tokens: any): tokens is Tokens =>
  typeof tokens?.access === 'string' && !!tokens.access && typeof tokens?.refresh === 'string' && !!tokens.refresh && Number.isFinite(tokens?.expiresIn);

/** This install's own id: made once, kept on the device. The sign-in service counts devices by it. */
const deviceId = async (): Promise<string> => {
  const kept = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (kept) return kept;
  const made = Crypto.randomUUID();
  await SecureStore.setItemAsync(DEVICE_ID_KEY, made);
  return made;
};

const deviceBlock = async () => ({
  id: await deviceId(),
  model: Device.modelName ?? Platform.OS,
  formFactor: Device.deviceType === Device.DeviceType.TABLET ? 'tablet' : 'phone',
  platform: Platform.OS,
  class: 'native',
  // An emulator or simulator gets a one-hour session.
  ...(Device.isDevice ? {} : { emulator: true }),
});

/** `acme-prod-default--eun1-az1--x-s3` → `eun1-az1`. */
const zoneOfBucket = (bucketName: string | undefined): string | undefined => /--(.+?)--/.exec(bucketName ?? '')?.[1];

/** Where the viewer's own files are kept; the sign-in service needs it to open a session. */
const viewerStorage = (app: AppFile) => {
  const profiles = bucketOf(app.storage.profiles);
  const az = profiles?.availabilityZoneId ?? zoneOfBucket(profiles?.bucketName);
  if (!profiles || !az) throw new Error('The app file names no storage for viewer accounts, so viewers cannot sign in.');
  return { region: profiles.region, az };
};

let current: Session | null = null;

const keep = async (account: Account, tokens: Tokens): Promise<Session> => {
  await SecureStore.setItemAsync(REFRESH_KEY, tokens.refresh);
  current = { account, tokens, accessUntil: Date.now() + tokens.expiresIn * 1000 };
  return current;
};

const forget = async (): Promise<void> => {
  current = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY);
};

/** The session ended on the server (signed out elsewhere, account closed): the viewer signs in again. */
export class SessionEndedError extends Error {
  constructor() {
    super('Your session has ended. Sign in again.');
    this.name = 'SessionEndedError';
  }
}

const SIGN_IN_REFUSALS: Record<string, string> = {
  invalid_credentials: 'That email and password do not match an account.',
  account_disabled: 'This account is switched off.',
  account_expired: 'This account has expired.',
  account_suspended: 'This account is paused.',
  account_cancelled: 'This account is cancelled.',
};

/** Signs a viewer in with their email (or username) and password. */
export const signIn = async (app: AppFile, username: string, password: string): Promise<Session> => {
  const response = await postJson(`${AUTH_API}/auth/login`, {
    clientName: encodeField(app.client),
    deploymentName: encodeField(app.deployment),
    serviceName: encodeField(app.branding.service),
    username: encodeField(username.trim()),
    password: encodeField(password),
    storage: viewerStorage(app),
    device: await deviceBlock(),
  });
  const body = await jsonOf(response);
  if (response.status === 200 && body?.success === true && body.user) {
    if (!validTokens(body.tokens)) throw new Error('The sign-in service answered without a session.');
    return keep(body.user, body.tokens);
  }
  if (response.status === 401) throw new Error(SIGN_IN_REFUSALS[body?.error] ?? SIGN_IN_REFUSALS.invalid_credentials);
  if (response.status === 409 && body?.error === 'device_limit_reached') {
    throw new Error(`This account is already signed in on ${body.max} devices, the most it may use. Sign out on one of them first.`);
  }
  if (response.status === 429) throw new Error('Too many attempts. Wait a minute and try again.');
  throw new Error(`Signing in failed (${response.status}${body?.message ? `: ${body.message}` : ''}).`);
};

/**
 * Asks the sign-in service for the next tokens with the refresh token. A refusal ends the
 * session (`SessionEndedError`); a failure to reach the service is thrown as it is.
 */
const refresh = async (refreshToken: string): Promise<Session> => {
  const response = await postJson(`${AUTH_API}/auth/refresh`, { refresh: refreshToken, deviceId: await deviceId() });
  const body = await jsonOf(response);
  if (response.status === 200 && body?.user && validTokens(body.tokens)) return keep(body.user, body.tokens);
  if (response.status === 401) {
    await forget();
    throw new SessionEndedError();
  }
  throw new Error(`The sign-in service could not renew the session (${response.status}).`);
};

/** The session this device kept, renewed; null when nobody is signed in here. */
export const restoreSession = async (): Promise<Session | null> => {
  const kept = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!kept) return null;
  try {
    return await refresh(kept);
  } catch (error) {
    if (error instanceof SessionEndedError) return null;
    throw error;
  }
};

/** The access token, renewed first when it is about to end. */
const accessToken = async (): Promise<string> => {
  if (!current) throw new SessionEndedError();
  if (Date.now() > current.accessUntil - ACCESS_MARGIN_MS) await refresh(current.tokens.refresh);
  return current!.tokens.access;
};

/** A POST with the viewer's access token; a refused token is renewed once and the call sent again. */
const postSigned = async (url: string, body: unknown): Promise<Response> => {
  const first = await postJson(url, body, { Authorization: `Bearer ${await accessToken()}` });
  if (first.status !== 401) return first;
  await refresh(current!.tokens.refresh);
  const second = await postJson(url, body, { Authorization: `Bearer ${current!.tokens.access}` });
  if (second.status === 401) {
    await forget();
    throw new SessionEndedError();
  }
  return second;
};

/**
 * Signs this device out: the session is ended on the server and forgotten here. When the server
 * could not be told, the device still forgets it, and the answer says why.
 */
export const signOut = async (): Promise<string | null> => {
  const kept = current?.tokens.refresh ?? (await SecureStore.getItemAsync(REFRESH_KEY));
  let problem: string | null = null;
  if (kept) {
    try {
      const response = await postJson(`${AUTH_API}/auth/logout`, { refresh: kept });
      if (!response.ok) problem = `The server answered ${response.status} to the sign-out.`;
    } catch (error) {
      problem = (error as Error).message;
    }
  }
  await forget();
  return problem;
};

/* ─── Sign-up ──────────────────────────────────────────────────────────── */

/** The country the device is in, as ISO 3166-1 alpha-2 (`NL`). */
const deviceCountry = async (): Promise<string> => {
  const where = await readFile<{ country?: string }>(LOCATION_LOOKUP, 'Your location');
  if (typeof where.country !== 'string' || !/^[A-Z]{2}$/i.test(where.country)) throw new Error('Your location could not be told.');
  return where.country.toUpperCase();
};

const SIGN_UP_REFUSALS: Record<string, string> = {
  email_required: 'Give your email address.',
  name_required: 'Give your first and last name.',
  not_in_country: 'This service is not offered in your country.',
  location_unknown: 'This service could not tell which country you are in.',
  mail_sent_error: 'The email with your code could not be sent. Try again.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  weak_password: 'Choose a stronger password.',
  system_setup_error: 'Sign-up is not set up for this service yet.',
};

export type SignUpResult =
  /** The account is ready: sign in with the email and password. */
  | { kind: 'ready' }
  /** The service checks new emails: a code was sent; `username` confirms it. */
  | { kind: 'verify'; username: string };

const query = (app: AppFile) =>
  `client=${encodeURIComponent(app.client)}&deployment=${encodeURIComponent(app.deployment)}&service=${encodeURIComponent(app.branding.service)}`;

/** Makes a viewer account on the app's sign-up plan, as MwareTV's apps do. */
export const signUp = async (
  app: AppFile,
  form: { firstName: string; lastName: string; email: string; password: string }
): Promise<SignUpResult> => {
  const cart = app.settings.register_cart?.id;
  if (!offersSignUp(app) || !cart) throw new Error('This app does not offer sign-up.');
  const response = await postJson(`${APPS_API}/register/register?${query(app)}`, {
    cart_id: cart,
    email: form.email.trim(),
    firstname: form.firstName.trim(),
    lastname: form.lastName.trim(),
    password: form.password,
    iso2: await deviceCountry(),
    model: Device.modelName ?? Platform.OS,
    uuid: await deviceId(),
    package_id: app.branding.packageid,
    // The sign-up screen asks the viewer to accept the terms before it sends.
    terms_accepted: true,
    ...(app.settings.languages?.[0]?.code ? { language: app.settings.languages[0].code } : {}),
  });
  const body = await jsonOf(response);
  if (body?.success === true && body.verify === true) {
    if (typeof body.username !== 'string' || !body.username) throw new Error('The sign-up answer named no account.');
    return { kind: 'verify', username: body.username };
  }
  if (body?.success === true) return { kind: 'ready' };
  if (body?.code === 'email_in_use') throw new Error('This email already has an account. Sign in instead.');
  throw new Error(SIGN_UP_REFUSALS[body?.error] ?? `Sign-up failed (${response.status}).`);
};

const VERIFY_REFUSALS: Record<string, string> = {
  code_invalid: 'That code is not right.',
  code_expired: 'That code has expired. Ask for a new one.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
};

/** Confirms the 6-digit code sent to the new account's email. */
export const confirmEmail = async (app: AppFile, username: string, code: string): Promise<void> => {
  const response = await postJson(`${APPS_API}/register/verify?${query(app)}`, { username, code: code.replace(/\D/g, '') });
  const body = await jsonOf(response);
  if (body?.success === true) return;
  throw new Error(VERIFY_REFUSALS[body?.error] ?? `The code could not be checked (${response.status}).`);
};

/** Sends the code again. */
export const resendCode = async (app: AppFile, username: string): Promise<void> => {
  const response = await postJson(`${APPS_API}/register/resend?${query(app)}`, { username });
  const body = await jsonOf(response);
  if (body?.success === true) return;
  throw new Error(SIGN_UP_REFUSALS[body?.error] ?? `No new code could be sent (${response.status}).`);
};

/* ─── The catalogue ────────────────────────────────────────────────────── */

export type Kind = 'movies' | 'series';

/** A per-language text: `name` is the language name ("English"), `description` the text. */
interface Translation {
  name: string;
  description: string;
}

interface ReleaseSchedules {
  enabled: boolean;
  schedules: { iso3: string; start: string; end: string }[];
}

/** A security block: how the title's stream is protected. */
interface Security {
  akamai_token_v3?: boolean;
  amagi_token?: boolean;
  drm?: { drm_enabled: boolean };
}

/** Pay-per-view: a title with an offer is sold on its own. */
interface Pricing {
  offers?: { rent: boolean; buy: boolean };
}

interface StreamSource {
  type: string;
  scheme: 'clear' | 'cbcs' | 'cenc';
  url: string;
  audio?: 'compat' | 'full';
  session?: boolean;
}

interface StreamBlock {
  url?: string;
  url_apple?: string;
  sources?: StreamSource[];
}

interface Images {
  poster?: string;
  background?: string;
  widescreen?: string;
}

/** One title on a rail. */
export interface Tile {
  _id: string;
  kind: Kind;
  name: string;
  titles?: Translation[];
  images?: Images;
  releaseschedules?: ReleaseSchedules;
}

export interface Rail {
  key: string;
  title: string;
  tiles: Tile[];
}

interface BundleCategory {
  name: string;
  translations: { language: string; genre: string }[];
  movies?: Omit<Tile, 'kind'>[];
  series?: Omit<Tile, 'kind'>[];
}

type BundleFile = { categories: BundleCategory[]; countries: string[] }[];

interface ProductFile {
  bundles: { movies?: string[]; series?: string[] };
}

const productIdOf = (product: { _id: string } | string | undefined): string =>
  typeof product === 'string' ? product : (product?._id ?? '');

/** A title's text in `language`, else its stored name. */
export const titleText = (item: { name: string; titles?: Translation[] }, language: string | undefined): string =>
  item.titles?.find((t) => t.name === language && t.description)?.description ?? item.name;

/** Shown when its release schedule for the viewer's country has started and not ended. */
const released = (item: { releaseschedules?: ReleaseSchedules; releaseschedule?: ReleaseSchedules }, country: string): boolean => {
  const schedules = item.releaseschedules ?? item.releaseschedule;
  if (!schedules?.enabled) return true;
  const mine = schedules.schedules.find((s) => s.iso3 === country);
  if (!mine) return true;
  const now = Date.now() / 1000;
  const start = Number(mine.start);
  const end = Number(mine.end);
  return !(start > 0 && now < start) && !(end > 0 && now > end);
};

/**
 * The viewer's catalogue: every movie and series bundle their plan and add-ons hold, one rail
 * per bundle category, in the order the bundles and their categories are published. Categories
 * of the same name and kind are joined into one rail.
 */
export const loadCatalogue = async (app: AppFile, account: Account): Promise<Rail[]> => {
  const productIds = [productIdOf(account.base_product?.product), ...(account.extra_products ?? []).map((extra) => productIdOf(extra.product))].filter(Boolean);
  if (productIds.length === 0) throw new Error('This account holds no plan, so there is nothing to watch yet.');

  const products = await Promise.all(
    productIds.map((id) => readFile<ProductFile>(`${serviceFolder(app)}/products/${id}_product.json`, 'Your plan'))
  );
  const bundleIds = (kind: Kind) => [...new Set(products.flatMap((product) => product.bundles?.[kind] ?? []))];

  const language = catalogueLanguage(app);
  const billingCountry = account.customer.billing_country;
  let deviceCountryAnswer: Promise<string> | undefined;

  const rails = new Map<string, Rail>();
  for (const kind of ['movies', 'series'] as const) {
    const ids = bundleIds(kind);
    const files = await Promise.all(
      ids.map((id) => readFile<BundleFile>(`${deploymentFolder(app)}/${kind}/bundles/${id}_bundle_v3.json`, `Bundle ${id}`))
    );
    for (const [index, file] of files.entries()) {
      const entry = file[0];
      if (!entry) throw new Error(`Bundle ${ids[index]} is empty.`);
      if (entry.countries.length > 0) {
        deviceCountryAnswer ??= deviceCountry();
        if (!entry.countries.includes(await deviceCountryAnswer)) continue;
      }
      for (const category of entry.categories) {
        const title = category.translations.find((t) => t.language === language)?.genre ?? category.name;
        const key = `${kind}:${title}`;
        const rail = rails.get(key) ?? { key, title, tiles: [] };
        for (const row of category[kind] ?? []) {
          if (!released(row, billingCountry) || rail.tiles.some((tile) => tile._id === row._id)) continue;
          rail.tiles.push({ ...row, kind });
        }
        rails.set(key, rail);
      }
    }
  }
  return [...rails.values()].filter((rail) => rail.tiles.length > 0);
};

export interface Episode {
  _id: string;
  name: string;
  number: number;
  titles?: Translation[];
  translations?: Translation[];
  images?: Images;
  streams?: { series?: StreamBlock };
  pricing?: Pricing;
}

export interface Season {
  _id: string;
  name: string;
  number: number;
  titles?: Translation[];
  episodes: Episode[];
  pricing?: Pricing;
}

/** A title's details file: what its page shows and what its player plays. */
export interface Details {
  _id: string;
  name: string;
  titles?: Translation[];
  translations?: Translation[];
  images?: Images;
  released?: string | number;
  security?: Security;
  pricing?: Pricing;
  streams?: { movies?: StreamBlock };
  seasons?: Season[];
}

/** A title's description in `language`; undefined when it has none in it. */
export const descriptionText = (item: { translations?: Translation[] }, language: string | undefined): string | undefined =>
  item.translations?.find((t) => t.name === language && t.description)?.description;

export const loadDetails = (app: AppFile, kind: Kind, id: string): Promise<Details> =>
  readFile<Details>(`${deploymentFolder(app)}/${kind}/details/${id}_details.json`, 'This title');

/**
 * An image through the resizer at a fixed size. Bundle rows carry bare file names, details
 * files the stored path; a full address is used as it is.
 */
export const imageUrl = (app: AppFile, kind: Kind, image: string | undefined, size: { w: number; h: number }): string | undefined => {
  if (!image) return undefined;
  if (/^https?:\/\//.test(image)) return image;
  const own = `${app.client.toLowerCase()}/${app.deployment.toLowerCase()}/`;
  let path: string;
  if (image.toLowerCase().startsWith(own)) path = image.slice(own.length);
  else if (image.includes('/images/')) {
    const parts = image.split('/');
    path = parts.slice(parts.indexOf('images') - 1).join('/');
  } else path = `${kind}/images/${image}`;
  const region = bucketOf(app.storage.deployment)!.region;
  return `${IMAGE_RESIZER}/${region}/${app.client.toLowerCase()}-${app.deployment.toLowerCase()}/${path}?storage=object&w=${size.w}&h=${size.h}&format=webp`;
};

/* ─── Playback ─────────────────────────────────────────────────────────── */

/** What one press of Play plays: a movie, or an episode of a series. */
export type Playable =
  | { kind: 'movies'; title: Details }
  | { kind: 'series'; title: Details; season: Season; episode: Episode };

const sold = (node: { pricing?: Pricing } | undefined): boolean => !!(node?.pricing?.offers?.rent || node?.pricing?.offers?.buy);

/**
 * Names a title sold on its own, so the token is refused unless the viewer bought or rented it.
 * A title that is not sold names nothing: it plays on the viewer's plan.
 */
const paidTarget = (play: Playable): Record<string, string | number> => {
  if (play.kind === 'movies') return sold(play.title) ? { content_type: 'movie', content_id: play.title._id } : {};
  if (!sold(play.episode) && !sold(play.season) && !sold(play.title)) return {};
  return {
    content_type: 'episode',
    content_id: play.episode._id,
    parent_id: play.title._id,
    season_id: play.season._id,
    season_number: play.season.number,
  };
};

/** The HLS address to play: a clear HLS source (stereo first), else the stream's own address. */
const hlsAddress = (block: StreamBlock | undefined, security: Security | undefined): string => {
  const sources = block?.sources ?? [];
  if (sources.some((s) => s.session)) throw new Error('This title plays through a partner service, which this app does not include.');
  if (sources.length > 0) {
    const clear = sources.filter((s) => s.type === 'hls' && s.scheme === 'clear' && s.url);
    const pick = clear.find((s) => s.audio !== 'full') ?? clear[0];
    if (pick) return pick.url;
    throw new Error('This title is only published with DRM, which this app does not include.');
  }
  if (security?.drm?.drm_enabled) throw new Error('This title is only published with DRM, which this app does not include.');
  const url = Platform.OS === 'ios' && block?.url_apple ? block.url_apple : block?.url;
  if (!url || url === 'external') throw new Error('This title has no stream to play yet.');
  return url;
};

/** The address the player opens: the stream's address with the viewer's playback token on it. */
export const playbackUrl = async (play: Playable): Promise<string> => {
  const security = play.title.security;
  const url = hlsAddress(play.kind === 'movies' ? play.title.streams?.movies : play.episode.streams?.series, security);
  if (security?.amagi_token) throw new Error('This title plays from a partner channel, which this app does not include.');
  if (!security?.akamai_token_v3) return url;

  const response = await postSigned(`${AUTH_API}/auth/akamai-token`, {
    url,
    type: 'vod',
    formFactor: Device.deviceType === Device.DeviceType.TABLET ? 'tablet' : 'phone',
    ...paidTarget(play),
  });
  const body = await jsonOf(response);
  if (response.status === 403 && body?.reason === 'not_entitled') {
    throw new Error('This title is sold on its own. Buy or rent it first, then play it here.');
  }
  if (!response.ok) throw new Error(`Playback was refused (${response.status}${body?.message ? `: ${body.message}` : ''}).`);
  if (typeof body?.fullUrl === 'string' && body.fullUrl) return body.fullUrl;
  throw new Error('The playback token answer had no address.');
};
