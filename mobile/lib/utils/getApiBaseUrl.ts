import Constants from 'expo-constants';
import { Platform } from 'react-native';

function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/, '');
}

function getLanHost() {
  const hostUri = Constants.expoConfig?.hostUri ?? Constants.linkingUri;

  if (!hostUri) {
    return null;
  }

  const withoutScheme = hostUri.replace(/^\w+:\/\//, '');
  const [host] = withoutScheme.split(':');

  return host || null;
}

export function getApiBaseUrl() {
  return getApiBaseUrlCandidates()[0];
}

export function getApiBaseUrlCandidates() {
  const candidates: string[] = [];

  // 1. Force environment variable if present (highest priority)
  const envBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (envBaseUrl && envBaseUrl.trim()) {
    candidates.push(normalizeBaseUrl(envBaseUrl));
  }

  // 2. Safely resolve local LAN IP dynamically for physical phones
  const host = getLanHost();
  if (host) {
    candidates.push(`http://${host}:8000`);
  }

  // 3. Fallback for iOS simulator / Android emulator
  candidates.push('http://127.0.0.1:8000');
  candidates.push('http://192.168.0.106:8000');
  candidates.push('http://192.168.0.107:8000');

  // Keep first occurrence of each value.
  return Array.from(new Set(candidates.map(normalizeBaseUrl)));
}

export function getAssetUrl(path: string) {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }

  return `${getApiBaseUrl()}/${path.replace(/^\/+/, '')}`;
}
