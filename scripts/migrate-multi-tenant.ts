import { db } from '../src/lib/server/db/index.js';
import { sql } from 'drizzle-orm';

async function main() {
	console.log('Applying multi-tenant schema migrations...');

	// 1. Stores table columns
	await db.execute(sql`
		ALTER TABLE stores ADD COLUMN IF NOT EXISTS slug text;
		ALTER TABLE stores ADD COLUMN IF NOT EXISTS description text;
		ALTER TABLE stores ADD COLUMN IF NOT EXISTS logo_url text;
		ALTER TABLE stores ADD COLUMN IF NOT EXISTS banner_url text;
		ALTER TABLE stores ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true NOT NULL;
	`);

	// Ensure unique slugs for any existing stores
	await db.execute(sql`
		UPDATE stores
		SET slug = 'store-' || SUBSTRING(id::text, 1, 8)
		WHERE slug IS NULL OR slug = 'main-store';

		-- Give the earliest created store the canonical 'main-store' slug
		UPDATE stores
		SET slug = 'main-store'
		WHERE id = (SELECT id FROM stores ORDER BY created_at ASC LIMIT 1);

		ALTER TABLE stores ALTER COLUMN slug SET NOT NULL;
		ALTER TABLE stores ALTER COLUMN slug SET DEFAULT 'main-store';
	`);

	// 2. Stores unique slug index
	await db.execute(sql`
		CREATE UNIQUE INDEX IF NOT EXISTS stores_slug_uq ON stores (slug);
	`);

	// 3. Products composite barcode index
	await db.execute(sql`
		DROP INDEX IF EXISTS products_barcode_uq;
		DROP INDEX IF EXISTS products_barcode_idx;
		CREATE UNIQUE INDEX IF NOT EXISTS products_store_barcode_uq ON products (store_id, barcode) WHERE barcode IS NOT NULL;
	`);

	// 4. Sales composite invoice number index
	await db.execute(sql`
		ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_invoice_number_unique;
		CREATE UNIQUE INDEX IF NOT EXISTS sales_store_invoice_uq ON sales (store_id, invoice_number);
	`);

	// 5. Invoice sequences composite index
	await db.execute(sql`
		CREATE UNIQUE INDEX IF NOT EXISTS invoice_seq_store_node_uq ON invoice_sequences (store_id, node_id);
	`);

	// 6. Sync outbox store_id column and composite index
	await db.execute(sql`
		ALTER TABLE sync_outbox ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES stores(id);
		CREATE INDEX IF NOT EXISTS sync_outbox_store_target_pending_idx ON sync_outbox (store_id, target_node, sent_at) WHERE sent_at IS NULL;
	`);

	console.log('✅ Multi-tenant schema migration applied successfully.');
	process.exit(0);
}

main().catch((err) => {
	console.error('❌ Migration failed:', err);
	process.exit(1);
});
