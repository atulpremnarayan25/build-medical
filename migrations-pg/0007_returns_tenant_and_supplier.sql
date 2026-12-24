ALTER TABLE "stores" ALTER COLUMN "slug" SET DEFAULT ('store-' || SUBSTRING(gen_random_uuid()::text, 1, 8));--> statement-breakpoint
ALTER TABLE "returns" ADD COLUMN IF NOT EXISTS "store_id" uuid REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "returns" ADD COLUMN IF NOT EXISTS "supplier_id" uuid REFERENCES "suppliers"("id");--> statement-breakpoint
UPDATE "returns" r SET "store_id" = s."store_id" FROM "sales" s WHERE r."original_sale_id" = s."id" AND r."store_id" IS NULL;--> statement-breakpoint
UPDATE "returns" r SET "store_id" = p."store_id", "supplier_id" = COALESCE(r."supplier_id", p."supplier_id") FROM "purchases" p WHERE r."original_purchase_id" = p."id" AND (r."store_id" IS NULL OR r."supplier_id" IS NULL);--> statement-breakpoint
UPDATE "returns" r SET "store_id" = COALESCE(r."store_id", pr."store_id"), "supplier_id" = COALESCE(r."supplier_id", b."supplier_id") FROM "return_items" ri JOIN "batches" b ON ri."batch_id" = b."id" JOIN "products" pr ON b."product_id" = pr."id" WHERE ri."return_id" = r."id" AND (r."store_id" IS NULL OR r."supplier_id" IS NULL);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "returns_store_idx" ON "returns" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "returns_supplier_idx" ON "returns" USING btree ("supplier_id");
