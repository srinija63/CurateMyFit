import { getApiBaseUrlCandidates } from '@/lib/utils/getApiBaseUrl';

type ApiErrorResponse = {
  detail?: string;
};

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrls = getApiBaseUrlCandidates();
  const headers = {
    Accept: 'application/json',
    ...(init?.headers ?? {}),
  };

  let response: Response | null = null;
  let lastNetworkError: string | null = null;
  let endpoint = `${baseUrls[0]}${path}`;

  for (const baseUrl of baseUrls) {
    endpoint = `${baseUrl}${path}`;
    try {
      response = await fetch(endpoint, {
        ...init,
        headers,
      });
      break;
    } catch (error: unknown) {
      lastNetworkError = error instanceof Error ? error.message : String(error);
    }
  }

  if (!response) {
    throw new Error(`Network error calling ${endpoint}: ${lastNetworkError ?? 'Unknown network error'}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const body = contentType.includes('application/json')
    ? ((await response.json()) as T | ApiErrorResponse)
    : await response.text();

  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'detail' in body && body.detail) {
      throw new Error(body.detail);
    }

    const fallback =
      typeof body === 'string' && body.trim().length > 0 ? body : 'Request failed. Please try again.';
    throw new Error(fallback);
  }

  return body as T;
}
