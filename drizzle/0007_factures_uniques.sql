DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "invoices" WHERE "status" <> 'annulee' AND "mission_id" IS NOT NULL GROUP BY "mission_id" HAVING count(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "invoices_active_mission_idx" ON "invoices" USING btree ("mission_id") WHERE "invoices"."status" <> 'annulee' and "invoices"."mission_id" is not null;
  END IF;
END $$;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "invoices" WHERE "status" <> 'annulee' AND "quote_id" IS NOT NULL GROUP BY "quote_id" HAVING count(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "invoices_active_quote_idx" ON "invoices" USING btree ("quote_id") WHERE "invoices"."status" <> 'annulee' and "invoices"."quote_id" is not null;
  END IF;
END $$;
