import { describe, expect, test } from 'vitest';
import { fetchLinkPreview, isPublicAddress, type LinkPreviewDeps } from './link-preview.ts';

describe('link previews', () => {
  test('only public addresses may be fetched', () => {
    for (const address of ['93.184.216.34', '8.8.8.8', '2606:2800:220:1:248:1893:25c8:1946']) expect(isPublicAddress(address), address).toBe(true);
    for (const address of ['127.0.0.1', '10.0.0.5', '172.16.3.1', '172.31.255.255', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
      '::1', '::', 'fe80::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:10.1.2.3', 'not-an-ip', '']) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });

  const html = (extra = '') => `<html><head><title>Fallback &amp; title</title><meta property="og:title" content="Molleton &quot;gratté&quot;">${extra}</head></html>`;
  function site(pages: Record<string, () => Response>, addresses: Record<string, string[]> = {}): LinkPreviewDeps & { requested: string[] } {
    const requested: string[] = [];
    return {
      requested,
      lookup: async (host) => addresses[host] ?? ['93.184.216.34'],
      fetch: (async (input: URL) => {
        requested.push(input.toString());
        const page = pages[input.toString()];
        if (!page) return new Response('', { status: 404 });
        return page();
      }) as unknown as typeof fetch,
    };
  }
  const page = (body: string, type = 'text/html; charset=utf-8') => () => new Response(body, { headers: { 'content-type': type } });

  test('reads the title and downloads the declared image, resolving relative addresses', async () => {
    const deps = site({
      'https://tissus.example/molleton': page(html('<meta property="og:image" content="/img/a.png">')),
      'https://tissus.example/img/a.png': page('PNGDATA', 'image/png'),
    });
    const preview = await fetchLinkPreview('https://tissus.example/molleton', deps);
    expect(preview?.title).toBe('Molleton "gratté"');
    expect(preview?.image).toEqual({ bytes: Buffer.from('PNGDATA'), extension: 'png' });
  });

  test('falls back to the page title and ignores images of other types', async () => {
    const deps = site({
      'https://a.example/': page('<title>Fallback &amp; title</title><meta property="og:image" content="https://a.example/x.svg">'),
      'https://a.example/x.svg': page('<svg/>', 'image/svg+xml'),
    });
    expect(await fetchLinkPreview('https://a.example/', deps)).toEqual({ title: 'Fallback & title', image: null });
  });

  test('never fetches private hosts, directly, by name or through a redirect', async () => {
    const deps = site(
      {
        'https://public.example/': () => new Response('', { status: 302, headers: { location: 'http://192.168.1.1/admin' } }),
        'http://192.168.1.1/admin': page(html()),
        'http://intranet.example/': page(html()),
      },
      { 'intranet.example': ['10.0.0.8'], 'mixed.example': ['93.184.216.34', '127.0.0.1'] },
    );
    expect(await fetchLinkPreview('http://192.168.1.1/admin', deps)).toBeNull();
    expect(await fetchLinkPreview('http://intranet.example/', deps)).toBeNull();
    expect(await fetchLinkPreview('http://mixed.example/', deps)).toBeNull();
    expect(await fetchLinkPreview('https://public.example/', deps)).toBeNull();
    expect(await fetchLinkPreview('file:///etc/passwd', deps)).toBeNull();
    expect(await fetchLinkPreview('https://user:pw@public.example/', deps)).toBeNull();
    expect(deps.requested).toEqual(['https://public.example/']);
  });

  test('gives up on pages that are not HTML or are too large', async () => {
    const deps = site({
      'https://a.example/file.pdf': page('%PDF', 'application/pdf'),
      'https://a.example/huge': page('x'.repeat(600 * 1024)),
    });
    expect(await fetchLinkPreview('https://a.example/file.pdf', deps)).toBeNull();
    expect(await fetchLinkPreview('https://a.example/huge', deps)).toBeNull();
  });
});
