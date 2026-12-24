ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "slug" text;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'confirmed' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'confirmed' NOT NULL;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "description" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "logo_url" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "banner_url" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE "stores" SET "slug" = 'store-' || SUBSTRING("id"::text, 1, 8) WHERE "slug" IS NULL OR "slug" = 'main-store';--> statement-breakpoint
UPDATE "stores" SET "slug" = 'main-store' WHERE "id" = (SELECT "id" FROM "stores" ORDER BY "created_at" ASC LIMIT 1);--> statement-breakpoint
ALTER TABLE "stores" ALTER COLUMN "slug" SET DEFAULT ('store-' || SUBSTRING(gen_random_uuid()::text, 1, 8));--> statement-breakpoint
ALTER TABLE "stores" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stores_slug_uq" ON "stores" USING btree ("slug");--> statement-breakpoint
DROP INDEX IF EXISTS "products_barcode_uq";--> statement-breakpoint
DROP INDEX IF EXISTS "products_barcode_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "products_store_barcode_uq" ON "products" USING btree ("store_id", "barcode") WHERE barcode IS NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" DROP CONSTRAINT IF EXISTS "sales_invoice_number_unique";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sales_store_invoice_uq" ON "sales" USING btree ("store_id", "invoice_number");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invoice_seq_store_node_uq" ON "invoice_sequences" USING btree ("store_id", "node_id");--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN IF NOT EXISTS "store_id" uuid REFERENCES "stores"("id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_outbox_store_target_pending_idx" ON "sync_outbox" USING btree ("store_id", "target_node", "sent_at") WHERE sent_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customers_code_idx" ON "customers" USING btree ("store_id", "code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "suppliers_code_idx" ON "suppliers" USING btree ("store_id", "code");
