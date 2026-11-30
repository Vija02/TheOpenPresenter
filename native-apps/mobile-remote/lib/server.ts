import AsyncStorage from "@react-native-async-storage/async-storage";

const SERVER_URL_KEY = "serverUrl";

export const DEFAULT_SERVER_URL = normalizeServerUrl(
  process.env.EXPO_PUBLIC_DEFAULT_SERVER_URL || "https://theopenpresenter.com",
);

let serverUrl = DEFAULT_SERVER_URL;

export const getServerUrl = () => serverUrl;

export const isDefaultServer = () => serverUrl === DEFAULT_SERVER_URL;

export async function initServerUrl() {
  const stored = await AsyncStorage.getItem(SERVER_URL_KEY).catch(() => null);
  if (stored) serverUrl = stored;
  return serverUrl;
}

export async function setServerUrl(url: string) {
  serverUrl = normalizeServerUrl(url);
  if (serverUrl === DEFAULT_SERVER_URL) {
    await AsyncStorage.removeItem(SERVER_URL_KEY);
  } else {
    await AsyncStorage.setItem(SERVER_URL_KEY, serverUrl);
  }
}

export function normalizeServerUrl(input: string) {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const parsed = new URL(url);
  return `${parsed.protocol}//${parsed.host}`;
}

export const displayHost = (url: string) => url.replace(/^https?:\/\//, "");

export const serverLabel = (url: string) =>
  /^https:\/\/(www\.)?theopenpresenter\.com$/.test(url)
    ? "TheOpenPresenter.com"
    : displayHost(url);
