import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createApiApp } from '../server.ts';

process.env.DISABLE_STATIC_SNAPSHOT = '1';

const OUT_DIR = path.resolve(process.cwd(), 'static-data-out');

interface CatalogPayload {
  items?: unknown[];
  sportsMatches?: unknown[];
  sportsStandings?: unknown[];
  totalPages?: number;
  page?: number;
  [key: string]: unknown;
}

async function fetchJson(url: string, timeoutMs = 45_000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function writeSnapshot(filename: string, data: unknown): Promise<number> {
  const filePath = path.join(OUT_DIR, filename);
  const json = JSON.stringify(data);
  await fs.writeFile(filePath, json, 'utf8');
  return Buffer.byteLength(json, 'utf8');
}

async function buildLatestPool(
  baseUrl: string,
  source: 'horizon' | 'sodium',
  generatedAt: string,
): Promise<Record<string, unknown> | null> {
  const pages = [1, 2, 3, 4];
  const merged: unknown[] = [];
  const seenUrls = new Set<string>();
  let totalPages = 1;
  let sourceName = source === 'sodium' ? 'Sodium' : 'Horizon';
  let sourceBaseUrl = '';

  for (const p of pages) {
    try {
      const payload = (await fetchJson(
        `${baseUrl}/api/catalog?source=${source}&category=latest&page=${p}`,
      )) as CatalogPayload;
      if (typeof payload.sourceName === 'string') sourceName = payload.sourceName;
      if (typeof payload.baseUrl === 'string') sourceBaseUrl = payload.baseUrl;
      if (typeof payload.totalPages === 'number' && payload.totalPages > totalPages) {
        totalPages = payload.totalPages;
      }
      const items = Array.isArray(payload.items) ? payload.items : [];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const pageUrl = (item as { pageUrl?: string }).pageUrl;
        if (!pageUrl || seenUrls.has(pageUrl)) continue;
        seenUrls.add(pageUrl);
        merged.push(item);
      }
    } catch (err) {
      console.warn(`[static-data] ${source} latest page ${p} skipped:`, err instanceof Error ? err.message : err);
    }
  }

  if (merged.length === 0) return null;
  return {
    generatedAt,
    source,
    sourceName,
    baseUrl: sourceBaseUrl,
    totalPages,
    pageSize: 30,
    items: merged,
  };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const app = createApiApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    server.close();
    throw new Error('Could not bind ephemeral local port.');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const generatedAt = new Date().toISOString();
  const written: Record<string, { bytes: number; items?: number; matches?: number }> = {};

  try {
    // 1. Rust full sports catalog (matches + standings + live streams)
    try {
      const rust = (await fetchJson(`${baseUrl}/api/catalog?source=rust&category=all`, 90_000)) as CatalogPayload;
      const matches = Array.isArray(rust.sportsMatches) ? rust.sportsMatches : [];
      const standings = Array.isArray(rust.sportsStandings) ? rust.sportsStandings : [];
      if (matches.length > 0 || standings.length > 0) {
        const bytes = await writeSnapshot('rust-catalog.json', { ...rust, generatedAt });
        written['rust-catalog.json'] = { bytes, matches: matches.length };
      } else {
        console.warn('[static-data] rust-catalog.json skipped (empty payload)');
      }
    } catch (err) {
      console.warn('[static-data] rust-catalog.json failed:', err instanceof Error ? err.message : err);
    }

    // 2. Rust live streams list
    try {
      const live = (await fetchJson(`${baseUrl}/api/rust-live`, 30_000)) as { streams?: unknown[] };
      if (Array.isArray(live.streams)) {
        const bytes = await writeSnapshot('rust-live.json', { ...live, generatedAt });
        written['rust-live.json'] = { bytes, items: live.streams.length };
      }
    } catch (err) {
      console.warn('[static-data] rust-live.json failed:', err instanceof Error ? err.message : err);
    }

    // 3. Horizon & Sodium home page (all, page 1, with spotlight) + latest pool (pages 1–4)
    for (const source of ['horizon', 'sodium'] as const) {
      try {
        const home = (await fetchJson(
          `${baseUrl}/api/catalog?source=${source}&category=all&page=1`,
          45_000,
        )) as CatalogPayload;
        const items = Array.isArray(home.items) ? home.items : [];
        if (items.length > 0) {
          const bytes = await writeSnapshot(`${source}-all-p1.json`, { ...home, generatedAt });
          written[`${source}-all-p1.json`] = { bytes, items: items.length };
        }
      } catch (err) {
        console.warn(`[static-data] ${source}-all-p1.json failed:`, err instanceof Error ? err.message : err);
      }

      const latestPool = await buildLatestPool(baseUrl, source, generatedAt);
      if (latestPool) {
        const items = latestPool.items as unknown[];
        const bytes = await writeSnapshot(`${source}-latest.json`, latestPool);
        written[`${source}-latest.json`] = { bytes, items: items.length };
      }
    }

    // 4. App update release metadata
    try {
      const update = (await fetchJson(`${baseUrl}/api/app-update`, 20_000)) as { available?: boolean };
      if (update && typeof update.available === 'boolean') {
        const bytes = await writeSnapshot('app-update.json', { ...update, generatedAt });
        written['app-update.json'] = { bytes };
      }
    } catch (err) {
      console.warn('[static-data] app-update.json failed:', err instanceof Error ? err.message : err);
    }

    await writeSnapshot('meta.json', { generatedAt, files: written });
    console.log('[static-data] generated:', JSON.stringify(written, null, 2));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  if (Object.keys(written).length === 0) {
    throw new Error('No static data files were generated.');
  }
}

main().catch((err) => {
  console.error('[static-data] fatal error:', err);
  process.exit(1);
});
