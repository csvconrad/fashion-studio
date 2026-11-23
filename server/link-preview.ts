import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_PAGE_BYTES = 512 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;
const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/**
 * Whether an IP address is on the public internet. Loopback, private, link-local,
 * carrier-grade NAT, multicast and reserved ranges are not: the server must never be
 * made to fetch from its own network.
 */
export function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a, b] = address.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || b === 0)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPublicAddress(mapped[1]);
    if (lower === '::' || lower === '::1') return false;
    // Unique local fc00::/7, link-local fe80::/10, multicast ff00::/8.
    return !/^(f[cd]|fe[89ab]|ff)/.test(lower);
  }
  return false;
}

export type LinkPreviewDeps = {
  lookup: (host: string) => Promise<string[]>;
  fetch: typeof fetch;
};

const defaults: LinkPreviewDeps = {
  lookup: async (host) => (await dnsLookup(host, { all: true })).map((entry) => entry.address),
  fetch,
};

/** Fetches a public http(s) URL, following a few redirects and checking every hop. Null when it is not allowed or fails. */
async function fetchPublic(url: string, accept: string, deps: LinkPreviewDeps): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let target: URL;
    try {
      target = new URL(current);
    } catch {
      return null;
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    if (target.username || target.password) return null;
    const host = target.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [host] : await deps.lookup(host).catch(() => []);
    if (addresses.length === 0 || !addresses.every(isPublicAddress)) return null;

    const response = await deps
      .fetch(target, { redirect: 'manual', headers: { accept, 'user-agent': 'link-preview' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
      .catch(() => null);
    if (!response) return null;
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (!location) return response.ok ? response : null;
    current = new URL(location, target).toString();
  }
  return null;
}

/** Reads at most `limit` bytes of a response body; null when it is larger. */
async function readLimited(response: Response, limit: number): Promise<Buffer | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, entity: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" })[entity] ?? '').trim();

function meta(html: string, property: string): string | null {
  const tag = new RegExp(`<meta\\b[^>]*(?:property|name)=["']${property}["'][^>]*>`, 'i').exec(html)?.[0];
  const content = tag && /content=["']([^"']*)["']/i.exec(tag)?.[1];
  return content ? decode(content) : null;
}

export type LinkPreview = { title: string; image: { bytes: Buffer; extension: string } | null };

/**
 * The title and preview image a web page declares for itself. Only public pages are
 * fetched, nothing is sent but the request, and sizes are capped. Null when there is
 * nothing to show.
 */
export async function fetchLinkPreview(url: string, deps: LinkPreviewDeps = defaults): Promise<LinkPreview | null> {
  const page = await fetchPublic(url, 'text/html', deps);
  if (!page || !(page.headers.get('content-type') ?? '').includes('html')) return null;
  const body = await readLimited(page, MAX_PAGE_BYTES);
  if (!body) return null;
  const html = body.toString('utf8');
  const title = (meta(html, 'og:title') ?? decode(/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '')).slice(0, 200);

  let image: LinkPreview['image'] = null;
  const imageUrl = meta(html, 'og:image');
  if (imageUrl) {
    const response = await fetchPublic(new URL(imageUrl, page.url || url).toString(), 'image/*', deps).catch(() => null);
    const extension = response && IMAGE_TYPES[(response.headers.get('content-type') ?? '').split(';')[0].trim()];
    const bytes = response && extension ? await readLimited(response, MAX_IMAGE_BYTES) : null;
    if (bytes && extension) image = { bytes, extension };
  }
  return title || image ? { title, image } : null;
}
