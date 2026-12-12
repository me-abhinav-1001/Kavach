/**
 * Optional Postgres mirror for the JSON store (set DATABASE_URL, e.g. a free Neon database).
 *
 * Why a mirror and not a rewrite: Kavach runs as ONE container whose working store is a JSON
 * file (zero-key `docker compose up` must keep working with no database). Free hosts wipe that
 * file on every redeploy or sleep, which would erase accounts and family links. So:
 *   - on start, the latest snapshot is restored from Postgres into the file (if newer data exists);
 *   - after every write, the whole document is upserted into one row, debounced (≤ 1 write / 2 s)
 *     and flushed on shutdown.
 * One instance owns the data (Render free = one instance), so there are no write conflicts.
 * The store is small (bounded spaces, cases and sessions), so a single JSONB row is enough.
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const TABLE = 'kavach_store';
const ROW_ID = 'main';

/**
 * Connection options. TLS is decided here rather than by the URL's `sslmode` (whose meaning
 * changes in the next pg major): local databases and `sslmode=disable` → no TLS; Neon (valid
 * public certificates) → TLS with certificate verification; other hosts → TLS without
 * verification, as many managed Postgres hosts use their own CA.
 */
export function pgOptions(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    return { connectionString: databaseUrl };
  }
  const mode = url.searchParams.get('sslmode');
  url.searchParams.delete('sslmode');
  const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname) || !url.hostname.includes('.');
  const ssl = local || mode === 'disable' ? false : /\.neon\.tech$/.test(url.hostname) || mode === 'verify-full' ? { rejectUnauthorized: true } : { rejectUnauthorized: false };
  return { connectionString: url.toString(), ssl };
}

export async function createPgMirror({ databaseUrl, debounceMs = 2000, logger = console }) {
  const pool = new pg.Pool({ ...pgOptions(databaseUrl), max: 2, connectionTimeoutMillis: 8000 });
  await pool.query(`CREATE TABLE IF NOT EXISTS ${TABLE} (id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

  let pending = null;
  let timer = null;
  let writing = Promise.resolve();
  const flush = async () => {
    clearTimeout(timer);
    timer = null;
    if (!pending) return writing;
    const doc = pending;
    pending = null;
    writing = writing
      .then(() =>
        pool.query(
          `INSERT INTO ${TABLE} (id, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
          [ROW_ID, doc],
        ),
      )
      .catch((err) => logger.warn(`[store] Postgres mirror write failed (${err.message}); will retry on the next change`));
    return writing;
  };

  return {
    /** Writes the latest snapshot into `filePath` before the store opens it. Returns true if restored. */
    async restoreInto(filePath) {
      const { rows } = await pool.query(`SELECT data FROM ${TABLE} WHERE id = $1`, [ROW_ID]);
      if (!rows.length) return false;
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(rows[0].data));
      return true;
    },
    /** onPersist hook for createStore: serialises now, writes soon. */
    schedule(root) {
      pending = JSON.stringify(root);
      if (!timer) timer = setTimeout(flush, debounceMs);
    },
    flush,
    async close() {
      await flush();
      await pool.end();
    },
  };
}
