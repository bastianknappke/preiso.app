import { hasDatabase } from '../config.js';
import { getPool } from '../db/pool.js';
import { ensureFeedSchema, importAffiliateFeed } from '../services/feed-importer.js';

async function main() {
  if (!hasDatabase()) {
    console.error('DATABASE_URL fehlt in backend/.env.');
    process.exit(1);
  }

  const pool = getPool();
  await ensureFeedSchema(pool);

  // Supports PREISO_AFFILIATE_FEED_URLS="OBI|https://...,BAUHAUS|https://..." or active rows in feed_sources
  const envFeedsRaw = (process.env.PREISO_AFFILIATE_FEED_URLS ?? '').trim();
  if (envFeedsRaw) {
    for (const pair of envFeedsRaw.split(',').map((s) => s.trim()).filter(Boolean)) {
      const [storeChain, feedUrl] = pair.split('|').map((s) => s.trim());
      if (storeChain && feedUrl) {
        const res = await importAffiliateFeed(pool, { storeChain, feedUrl });
        console.log(`${storeChain}: ${res.importedProducts} Produkte / ${res.importedOffers} Preise importiert.`);
      }
    }
  }

  const configuredFeeds = await pool.query(
    `SELECT id, name, store_chain, feed_url, feed_type
     FROM feed_sources
     WHERE active = TRUE AND feed_url IS NOT NULL AND feed_url <> ''`
  );

  for (const row of configuredFeeds.rows) {
    if (row.feed_type === 'affiliate') {
      const res = await importAffiliateFeed(pool, {
        feedId: row.id as string,
        storeChain: row.store_chain as string,
        feedUrl: row.feed_url as string,
      });
      console.log(
        `${row.name}: ${res.importedProducts} Produkte / ${res.importedOffers} Angebote synchronisiert.`
      );
    }
  }

  const counts = await pool.query(
    `SELECT COUNT(*)::int AS total_sources,
            COUNT(NULLIF(feed_url, ''))::int AS connected_sources
     FROM feed_sources`
  );
  console.log(
    `Feed-Status: ${counts.rows[0]?.connected_sources ?? 0} von ${counts.rows[0]?.total_sources ?? 0} Partner-Feeds mit URL konfiguriert.`
  );
  await pool.end();
}

main().catch((err) => {
  console.error('Feed-Sync fehlgeschlagen:', err);
  process.exit(1);
});
