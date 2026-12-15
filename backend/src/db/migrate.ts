import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getPool } from './pool.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const SEED_STORES = [
  {
    id: 'store-kaufland-10115',
    name: 'Kaufland Berlin-Mitte',
    chain: 'Kaufland',
    store_type: 'supermarket',
    postal_code: '10115',
    city: 'Berlin',
    address: 'Chausseestr. 120',
    lng: 13.3812,
    lat: 52.5325,
  },
  {
    id: 'store-rewe-10115',
    name: 'REWE Chausseestraße',
    chain: 'REWE',
    store_type: 'supermarket',
    postal_code: '10115',
    city: 'Berlin',
    address: 'Chausseestr. 42',
    lng: 13.3834,
    lat: 52.5298,
  },
  {
    id: 'store-lidl-10119',
    name: 'Lidl Torstraße',
    chain: 'Lidl',
    store_type: 'discount',
    postal_code: '10119',
    city: 'Berlin',
    address: 'Torstr. 110',
    lng: 13.3941,
    lat: 52.5284,
  },
  {
    id: 'store-edeka-10117',
    name: 'EDEKA Friedrichstraße',
    chain: 'EDEKA',
    store_type: 'supermarket',
    postal_code: '10117',
    city: 'Berlin',
    address: 'Friedrichstr. 145',
    lng: 13.3879,
    lat: 52.5218,
  },
  {
    id: 'store-dm-10117',
    name: 'dm-drogerie markt Friedrichstraße',
    chain: 'dm',
    store_type: 'drugstore',
    postal_code: '10117',
    city: 'Berlin',
    address: 'Friedrichstr. 136',
    lng: 13.3872,
    lat: 52.5241,
  },
  {
    id: 'store-mediamarkt-10178',
    name: 'MediaMarkt Alexa Berlin',
    chain: 'MediaMarkt',
    store_type: 'electronics',
    postal_code: '10178',
    city: 'Berlin',
    address: 'Grunerstr. 20',
    lng: 13.4165,
    lat: 52.5193,
  },
  {
    id: 'store-saturn-10178',
    name: 'SATURN Alexanderplatz',
    chain: 'SATURN',
    store_type: 'electronics',
    postal_code: '10178',
    city: 'Berlin',
    address: 'Alexanderplatz 3',
    lng: 13.4128,
    lat: 52.5219,
  },
  {
    id: 'store-amazon-online',
    name: 'Amazon.de',
    chain: 'Amazon',
    store_type: 'online',
    postal_code: null,
    city: 'Online',
    address: 'Versand DE',
    lng: null,
    lat: null,
  },
  {
    id: 'store-cyberport-online',
    name: 'Cyberport.de',
    chain: 'Cyberport',
    store_type: 'online',
    postal_code: null,
    city: 'Online',
    address: 'Versand DE',
    lng: null,
    lat: null,
  },
  {
    id: 'store-flaschenpost-online',
    name: 'flaschenpost.de',
    chain: 'flaschenpost',
    store_type: 'online',
    postal_code: null,
    city: 'Online',
    address: 'Lieferung 120 Min',
    lng: null,
    lat: null,
  },
];

const SEED_ELECTRONICS_PRODUCTS = [
  {
    id: 'airpods-pro-2-usbc',
    ean: '0195949052484',
    name: 'Apple AirPods Pro (2. Generation) USB-C',
    brand: 'Apple',
    packageSize: 'In-Ear ANC · MagSafe Case',
    popularity: 950,
    offers: [
      { storeId: 'store-mediamarkt-10178', price: 219.0, shipping: 0, source: 'prospekt', eta: 'Abholung heute' },
      { storeId: 'store-amazon-online', price: 214.9, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
      { storeId: 'store-saturn-10178', price: 229.0, shipping: 0, source: 'community_scan', eta: null },
    ],
  },
  {
    id: 'apple-airtag-4er',
    ean: '0194252432358',
    name: 'Apple AirTag 4er Pack',
    brand: 'Apple',
    packageSize: '4 Stück',
    popularity: 880,
    offers: [
      { storeId: 'store-amazon-online', price: 94.0, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
      { storeId: 'store-mediamarkt-10178', price: 99.0, shipping: 0, source: 'prospekt', eta: 'Abholung heute' },
    ],
  },
  {
    id: 'logitech-mx-master-3s',
    ean: '5099206103726',
    name: 'Logitech MX Master 3S Kabellose Maus',
    brand: 'Logitech',
    packageSize: 'Graphit · USB-C / Bluetooth',
    popularity: 820,
    offers: [
      { storeId: 'store-cyberport-online', price: 74.9, shipping: 4.99, source: 'online_feed', eta: '1–2 Werktage' },
      { storeId: 'store-saturn-10178', price: 79.0, shipping: 0, source: 'prospekt', eta: 'Abholung heute' },
    ],
  },
  {
    id: 'samsung-t7-1tb',
    ean: '8806090312458',
    name: 'Samsung Portable SSD T7 1 TB',
    brand: 'Samsung',
    packageSize: '1 TB · USB 3.2 Gen 2',
    popularity: 810,
    offers: [
      { storeId: 'store-mediamarkt-10178', price: 89.0, shipping: 0, source: 'prospekt', eta: 'Abholung heute' },
      { storeId: 'store-amazon-online', price: 94.9, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
    ],
  },
  {
    id: 'anker-nano-65w',
    ean: '0194644099862',
    name: 'Anker 735 Nano II 65W GaN Ladegerät',
    brand: 'Anker',
    packageSize: '3-Port USB-C / USB-A',
    popularity: 790,
    offers: [
      { storeId: 'store-amazon-online', price: 29.99, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
      { storeId: 'store-saturn-10178', price: 39.99, shipping: 0, source: 'community_scan', eta: null },
    ],
  },
  {
    id: 'nintendo-switch-oled',
    ean: '0045496453435',
    name: 'Nintendo Switch OLED-Modell Weiß',
    brand: 'Nintendo',
    packageSize: '64 GB · 7" OLED',
    popularity: 920,
    offers: [
      { storeId: 'store-mediamarkt-10178', price: 319.0, shipping: 0, source: 'prospekt', eta: 'Abholung heute' },
      { storeId: 'store-cyberport-online', price: 314.0, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
    ],
  },
  {
    id: 'jbl-charge-5',
    ean: '6925281982071',
    name: 'JBL Charge 5 Bluetooth-Lautsprecher',
    brand: 'JBL',
    packageSize: 'Schwarz · IP67 · 20 Std. Akku',
    popularity: 850,
    offers: [
      { storeId: 'store-amazon-online', price: 119.0, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
      { storeId: 'store-saturn-10178', price: 129.0, shipping: 0, source: 'community_bon', eta: null },
    ],
  },
];

const SEED_FOOD_OFFERS = [
  {
    id: 'cola-12x1',
    ean: '5449000054227',
    name: 'Coca-Cola Original Kiste',
    brand: 'Coca-Cola',
    category: 'Getränke',
    packageSize: '12 × 1,0 L (zzgl. Pfand)',
    popularity: 990,
    offers: [
      { storeId: 'store-kaufland-10115', price: 10.99, shipping: 0, source: 'prospekt', eta: 'Gültig bis Sa' },
      { storeId: 'store-rewe-10115', price: 14.99, shipping: 0, source: 'community_bon', eta: null },
      { storeId: 'store-edeka-10117', price: 15.49, shipping: 0, source: 'community_scan', eta: null },
      { storeId: 'store-flaschenpost-online', price: 13.49, shipping: 0, source: 'online_feed', eta: 'Heute in 120 Min' },
    ],
  },
  {
    id: 'paulaner-spezi-20x05',
    ean: '4066600603405',
    name: 'Paulaner Spezi Kiste',
    brand: 'Paulaner',
    category: 'Getränke',
    packageSize: '20 × 0,5 L (zzgl. Pfand)',
    popularity: 960,
    offers: [
      { storeId: 'store-lidl-10119', price: 10.99, shipping: 0, source: 'prospekt', eta: 'Gültig bis Sa' },
      { storeId: 'store-rewe-10115', price: 15.49, shipping: 0, source: 'community_bon', eta: null },
      { storeId: 'store-flaschenpost-online', price: 14.99, shipping: 0, source: 'online_feed', eta: 'Heute in 120 Min' },
    ],
  },
  {
    id: 'redbull-24x250',
    ean: '9002490100070',
    name: 'Red Bull Energy Drink Tray',
    brand: 'Red Bull',
    category: 'Getränke',
    packageSize: '24 × 250 ml (zzgl. Pfand)',
    popularity: 940,
    offers: [
      { storeId: 'store-amazon-online', price: 21.99, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
      { storeId: 'store-kaufland-10115', price: 23.76, shipping: 0, source: 'community_scan', eta: null },
    ],
  },
  {
    id: 'lavazza-1kg',
    ean: '8000070022409',
    name: 'Lavazza Caffè Crema Classico',
    brand: 'Lavazza',
    category: 'Lebensmittel',
    packageSize: '1.000 g Ganze Bohne',
    popularity: 930,
    offers: [
      { storeId: 'store-amazon-online', price: 11.49, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
      { storeId: 'store-lidl-10119', price: 12.99, shipping: 0, source: 'prospekt', eta: 'Gültig bis Sa' },
      { storeId: 'store-kaufland-10115', price: 14.49, shipping: 0, source: 'community_bon', eta: null },
      { storeId: 'store-rewe-10115', price: 16.99, shipping: 0, source: 'community_bon', eta: null },
    ],
  },
  {
    id: 'nutella-750',
    ean: '3017620425035',
    name: 'Nutella Nuss-Nugat-Creme Vorratsglas',
    brand: 'Ferrero',
    category: 'Lebensmittel',
    packageSize: '750 g Glas',
    popularity: 910,
    offers: [
      { storeId: 'store-lidl-10119', price: 2.99, shipping: 0, source: 'prospekt', eta: 'Gültig bis Sa' },
      { storeId: 'store-rewe-10115', price: 4.49, shipping: 0, source: 'community_bon', eta: null },
      { storeId: 'store-amazon-online', price: 3.99, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
    ],
  },
  {
    id: 'persil-60wl',
    ean: '4015000968454',
    name: 'Persil Universal Megaperls',
    brand: 'Persil',
    category: 'Haushalt',
    packageSize: '60 Waschladungen',
    popularity: 900,
    offers: [
      { storeId: 'store-amazon-online', price: 13.99, shipping: 0, source: 'online_feed', eta: 'Lieferung übermorgen' },
      { storeId: 'store-dm-10117', price: 15.95, shipping: 0, source: 'community_scan', eta: null },
      { storeId: 'store-kaufland-10115', price: 16.49, shipping: 0, source: 'community_bon', eta: null },
      { storeId: 'store-rewe-10115', price: 18.49, shipping: 0, source: 'community_bon', eta: null },
    ],
  },
  {
    id: 'nivea-soft-200',
    ean: '4005900009098',
    name: 'NIVEA Soft Feuchtigkeitscreme',
    brand: 'NIVEA',
    category: 'Drogerie',
    packageSize: '200 ml Tiegel',
    popularity: 870,
    offers: [
      { storeId: 'store-dm-10117', price: 3.45, shipping: 0, source: 'community_scan', eta: null },
      { storeId: 'store-amazon-online', price: 2.89, shipping: 0, source: 'online_feed', eta: 'Lieferung morgen' },
    ],
  },
];

const SEED_COUPONS = [
  {
    id: 'coupon-mediamarkt-xmas-15',
    storeChain: 'MediaMarkt',
    title: 'Xmas-Deals & Club: 15 % auf 2. Artikel (ab je 100 €)',
    discountType: 'percent',
    discountValue: 15,
    minSpend: 200,
    category: 'Elektronik',
    activationType: 'club',
    codeOrHint: 'myMediaMarkt vor Ort vorzeigen',
    validUntilLabel: 'Bis 21.12.2026',
    conditionsText: 'Für myMediaMarkt-Mitglieder in teilnehmenden Märkten beim Kauf von 2 Artikeln ab je 100 € (Rabatt auf den günstigeren Artikel).',
    sourceLabel: 'MediaMarkt Dezember-Aktion 2026',
  },
  {
    id: 'coupon-saturn-xmas-deals',
    storeChain: 'SATURN',
    title: 'Xmas-Deals & mySaturn Feierabend-Aktionen (bis 10 %)',
    discountType: 'percent',
    discountValue: 10,
    minSpend: 50,
    category: 'Elektronik',
    activationType: 'club',
    codeOrHint: 'mySaturn App / Online-Konto',
    validUntilLabel: 'Bis 22.12.2026',
    conditionsText: 'Aktionspreise bis 22.12.2026 (08:59 Uhr) sowie wechselnde mySaturn-Coupons im Kundenkonto.',
    sourceLabel: 'SATURN Dezember-Aktion 2026',
  },
  {
    id: 'coupon-cyberport-nl-10',
    storeChain: 'Cyberport',
    title: '10 € Newsletter-Gutschein',
    discountType: 'fixed_eur',
    discountValue: 10,
    minSpend: 100,
    category: 'Elektronik',
    activationType: 'newsletter',
    codeOrHint: 'Per Newsletter-Anmeldung',
    validUntilLabel: 'Laufende Aktion',
    conditionsText: 'Einmalig für Neuanmeldungen zum Cyberport-Newsletter (Mindestbestellwert laut Aktionsbedingungen beachten).',
    sourceLabel: 'Cyberport.de',
  },
  {
    id: 'coupon-flaschenpost-15',
    storeChain: 'flaschenpost',
    title: '15 € Neukunden- / Freunde-Gutschein',
    discountType: 'fixed_eur',
    discountValue: 15,
    minSpend: 29,
    category: 'Getränke',
    activationType: 'referral',
    codeOrHint: 'Empfehlungslink / Neukunden-Code',
    validUntilLabel: 'Dezember 2026',
    conditionsText: '15 € Rabatt auf die erste Bestellung ab 29 € Mindestbestellwert (zzgl. Pfand; Lieferung ab ca. 69 € meist versandkostenfrei).',
    sourceLabel: 'flaschenpost.de',
  },
  {
    id: 'coupon-lidl-plus-advent',
    storeChain: 'Lidl',
    title: 'Lidl Plus Adventskalender: Tägliche App-Coupons',
    discountType: 'percent',
    discountValue: 10,
    minSpend: 15,
    category: 'Alle',
    activationType: 'app_coupon',
    codeOrHint: 'In Lidl Plus App aktivieren',
    validUntilLabel: 'Bis 24.12.2026',
    conditionsText: 'Vom 01.–24.12.2026 täglich wechselnde Produkt-Coupons & Gratis-Zugaben in der Lidl Plus App vor dem Scannen aktivieren.',
    sourceLabel: 'Lidl Plus Dezember 2026',
  },
  {
    id: 'coupon-rewe-bonus-advent',
    storeChain: 'REWE',
    title: 'REWE Bonus Adventskalender: Tägliche Bonus-Coupons',
    discountType: 'percent',
    discountValue: 10,
    minSpend: 20,
    category: 'Alle',
    activationType: 'app_coupon',
    codeOrHint: 'In REWE App (REWE Bonus) aktivieren',
    validUntilLabel: 'Bis 24.12.2026',
    conditionsText: 'Tägliche Bonus-Guthaben-Coupons im REWE Bonus Adventskalender bis 24.12.2026 direkt in der REWE App aktivieren.',
    sourceLabel: 'REWE App Dezember 2026',
  },
  {
    id: 'coupon-kaufland-xtra',
    storeChain: 'Kaufland',
    title: 'Kaufland Card XTRA: App-Coupons & Punkte',
    discountType: 'info',
    discountValue: 0,
    minSpend: 0,
    category: 'Alle',
    activationType: 'app_coupon',
    codeOrHint: 'Kaufland Card XTRA an der Kasse scannen',
    validUntilLabel: 'Laufend',
    conditionsText: '1 Treuepunkt pro Euro Einkaufswert sowie monatlich wechselnde App-Coupons in der Kaufland App.',
    sourceLabel: 'Kaufland.de',
  },
  {
    id: 'coupon-dm-app',
    storeChain: 'dm',
    title: 'dm App & Payback Marken-Coupons',
    discountType: 'info',
    discountValue: 0,
    minSpend: 0,
    category: 'Drogerie',
    activationType: 'app_coupon',
    codeOrHint: 'In Mein dm-App / Payback aktivieren',
    validUntilLabel: 'Laufend',
    conditionsText: 'Personalisierte Produkt-Coupons, Gratis-Zugaben und Payback-Extrapunkte vor dem Bezahlen aktivieren.',
    sourceLabel: 'dm.de',
  },
  {
    id: 'coupon-amazon-sparabo',
    storeChain: 'Amazon',
    title: 'Amazon Spar-Abo: bis zu 15 % auf Vorratsartikel',
    discountType: 'percent',
    discountValue: 10,
    minSpend: 0,
    category: 'Haushalt',
    activationType: 'spar_abo',
    codeOrHint: 'Auf der Produktseite „Spar-Abo“ wählen',
    validUntilLabel: 'Laufend (jederzeit kündbar)',
    conditionsText: '5–15 % Rabatt bei regelmäßiger Lieferung (z. B. Kaffee, Waschmittel, Spülmaschinentabs); nach Lieferung flexibel kündbar.',
    sourceLabel: 'Amazon.de',
  },
];

async function migrate() {
  const pool = getPool();
  const schemaPath = join(__dirname, 'schema.sql');
  const sql = await readFile(schemaPath, 'utf8');

  console.log('Führe Neon-Schema-Migration (inkl. PostGIS & pg_trgm) aus...');
  await pool.query(sql);

  await pool.query(
    `INSERT INTO postal_codes (postal_code, city, lat, lng, location)
     VALUES ('10115', 'Berlin', 52.5323, 13.3846, ST_SetSRID(ST_MakePoint(13.3846, 52.5323), 4326)::geography)
     ON CONFLICT (postal_code) DO NOTHING`
  );

  for (const store of SEED_STORES) {
    await pool.query(
      `INSERT INTO stores (id, name, chain, store_type, postal_code, city, address, location)
       VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         CASE WHEN $8::double precision IS NOT NULL AND $9::double precision IS NOT NULL
              THEN ST_SetSRID(ST_MakePoint($8, $9), 4326)::geography
              ELSE NULL END
       )
       ON CONFLICT (id) DO NOTHING`,
      [
        store.id,
        store.name,
        store.chain,
        store.store_type,
        store.postal_code,
        store.city,
        store.address,
        store.lng,
        store.lat,
      ]
    );
  }

  const storeChainMap = new Map(SEED_STORES.map((s) => [s.id, s]));

  for (const prod of SEED_ELECTRONICS_PRODUCTS) {
    await pool.query(
      `INSERT INTO products (id, ean, name, brand, category, package_size, source, popularity_score)
       VALUES ($1, $2, $3, $4, 'Elektronik', $5, 'preiso-seed', $6)
       ON CONFLICT (ean) DO UPDATE SET
         category = 'Elektronik',
         popularity_score = GREATEST(products.popularity_score, EXCLUDED.popularity_score)`,
      [prod.id, prod.ean, prod.name, prod.brand, prod.packageSize, prod.popularity]
    );

    for (const offer of prod.offers) {
      await pool.query(
        `INSERT INTO price_offers (id, product_id, store_id, price, shipping_cost, unit_price_label, source, delivery_eta_label)
         VALUES ($1, $2, $3, $4, $5, '', $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          `seed-${prod.id}-${offer.storeId}`,
          prod.id,
          offer.storeId,
          offer.price,
          offer.shipping,
          offer.source,
          offer.eta,
        ]
      );

      const storeMeta = storeChainMap.get(offer.storeId);
      if (storeMeta && storeMeta.store_type !== 'online') {
        await pool.query(
          `INSERT INTO chain_offers (id, product_id, chain, price, unit_price_label, source, valid_until_label)
           VALUES ($1, $2, $3, $4, '', $5, $6)
           ON CONFLICT (id) DO NOTHING`,
          [
            `chain-${prod.id}-${storeMeta.chain.toLowerCase()}`,
            prod.id,
            storeMeta.chain,
            offer.price,
            offer.source,
            offer.eta,
          ]
        );
      }
    }
  }

  for (const prod of SEED_FOOD_OFFERS) {
    const existing = await pool.query('SELECT id FROM products WHERE ean = $1 LIMIT 1', [prod.ean]);
    const productId = (existing.rows[0]?.id as string | undefined) ?? prod.id;
    if (!existing.rows[0]) {
      await pool.query(
        `INSERT INTO products (id, ean, name, brand, category, package_size, source, popularity_score)
         VALUES ($1, $2, $3, $4, $5, $6, 'preiso-seed', $7)
         ON CONFLICT (ean) DO NOTHING`,
        [productId, prod.ean, prod.name, prod.brand, prod.category, prod.packageSize, prod.popularity]
      );
    } else {
      await pool.query(
        `UPDATE products SET popularity_score = GREATEST(popularity_score, $2) WHERE id = $1`,
        [productId, prod.popularity]
      );
    }

    for (const offer of prod.offers) {
      await pool.query(
        `INSERT INTO price_offers (id, product_id, store_id, price, shipping_cost, unit_price_label, source, delivery_eta_label)
         VALUES ($1, $2, $3, $4, $5, '', $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          `seed-${prod.id}-${offer.storeId}`,
          productId,
          offer.storeId,
          offer.price,
          offer.shipping,
          offer.source,
          offer.eta,
        ]
      );

      const storeMeta = storeChainMap.get(offer.storeId);
      if (storeMeta && storeMeta.store_type !== 'online') {
        await pool.query(
          `INSERT INTO chain_offers (id, product_id, chain, price, unit_price_label, source, valid_until_label)
           VALUES ($1, $2, $3, $4, '', $5, $6)
           ON CONFLICT (id) DO NOTHING`,
          [
            `chain-${prod.id}-${storeMeta.chain.toLowerCase()}`,
            productId,
            storeMeta.chain,
            offer.price,
            offer.source,
            offer.eta,
          ]
        );
      }
    }
  }

  for (const coupon of SEED_COUPONS) {
    await pool.query(
      `INSERT INTO coupons (
         id, store_chain, title, discount_type, discount_value, min_spend,
         category, activation_type, code_or_hint, valid_until_label, conditions_text, source_label
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         discount_type = EXCLUDED.discount_type,
         discount_value = EXCLUDED.discount_value,
         min_spend = EXCLUDED.min_spend,
         valid_until_label = EXCLUDED.valid_until_label,
         conditions_text = EXCLUDED.conditions_text,
         source_label = EXCLUDED.source_label`,
      [
        coupon.id,
        coupon.storeChain,
        coupon.title,
        coupon.discountType,
        coupon.discountValue,
        coupon.minSpend,
        coupon.category,
        coupon.activationType,
        coupon.codeOrHint,
        coupon.validUntilLabel,
        coupon.conditionsText,
        coupon.sourceLabel,
      ]
    );
  }

  console.log('Migration & Store-Basisdaten erfolgreich abgeschlossen.');
  await pool.end();
}

migrate().catch((err) => {
  console.error('Migration fehlgeschlagen:', err);
  process.exit(1);
});
