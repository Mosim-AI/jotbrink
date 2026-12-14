import type { LinkMediaType, TweetEmbedData } from '../core/types';

export interface LinkPreviewResponse {
  url: string;
  mediaType: LinkMediaType;
  title: string;
  siteName: string;
  thumbnailDataUrl?: string;
  faviconDataUrl?: string;
  duration?: string;
  author?: string;
  tweet?: TweetEmbedData;
}

const inflightRequests = new Map<string, Promise<LinkPreviewResponse>>();

export async function fetchLinkPreview(
  url: string,
  options: { refresh?: boolean } = {}
): Promise<LinkPreviewResponse> {
  const key = options.refresh ? `${url}::refresh::${Date.now()}` : url;
  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const endpoint = `/api/link-preview?url=${encodeURIComponent(url)}${options.refresh ? '&refresh=1' : ''}`;

  const promise = (async () => {
    const res = await fetch(endpoint);
    const data = (await res.json()) as LinkPreviewResponse & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  })();

  inflightRequests.set(key, promise);
  try {
    return await promise;
  } finally {
    inflightRequests.delete(key);
  }
}
