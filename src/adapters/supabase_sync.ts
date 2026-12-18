import type { SyncEngine } from '../domain/sync_engine.ts';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

/**
 * Pushes pending outbox rows to Supabase REST API using native fetch (no SDK).
 * If Supabase URL or key is missing, sync stays disabled and returns cleanly.
 */
export async function runSupabaseSyncBatch(
  sync: SyncEngine,
  config: SupabaseConfig | null,
  fetchImpl: typeof fetch = fetch,
): Promise<{ enabled: boolean; pushed: number; failed: number }> {
  if (!config || !config.url || !config.anonKey) {
    return { enabled: false, pushed: 0, failed: 0 };
  }

  const pending = sync.listPending(25);
  let pushed = 0;
  let failed = 0;

  for (const item of pending) {
    const endpoint = `${config.url.replace(/\/$/, '')}/rest/v1/${item.tableName}`;
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: config.anonKey,
          Authorization: `Bearer ${config.anonKey}`,
          Prefer: 'resolution=merge-duplicates',
        },
        body: item.payloadJson,
      });

      if (res.ok) {
        sync.markSynced(item.id);
        pushed += 1;
      } else {
        sync.markRetryFailed(item.id, `HTTP ${res.status}`);
        failed += 1;
      }
    } catch (err) {
      sync.markRetryFailed(item.id, err instanceof Error ? err.message : 'Network error');
      failed += 1;
    }
  }

  return { enabled: true, pushed, failed };
}

