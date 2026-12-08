ALTER TABLE "maintenance" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "expense_id" uuid;--> statement-breakpoint
ALTER TABLE "maintenance" ADD COLUMN "unavailability_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "missions" ADD COLUMN "quote_id" uuid;--> statement-breakpoint
ALTER TABLE "official_documents" ADD COLUMN "contract_id" uuid;--> statement-breakpoint
ALTER TABLE "official_documents" ADD COLUMN "vehicle_id" uuid;--> statement-breakpoint
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_unavailability_id_vehicle_unavailability_id_fk" FOREIGN KEY ("unavailability_id") REFERENCES "public"."vehicle_unavailability"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missions" ADD CONSTRAINT "missions_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_documents" ADD CONSTRAINT "official_documents_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "official_documents" ADD CONSTRAINT "official_documents_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "payables" SET "expense_id" = NULL WHERE "expense_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "expenses" e WHERE e."id" = "payables"."expense_id");--> statement-breakpoint
ALTER TABLE "payables" ADD CONSTRAINT "payables_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "vehicles" SET "ownership" = 'proprietaire_partenaire' WHERE "owner_id" IS NOT NULL AND "ownership" = 'propre';--> statement-breakpoint
UPDATE "missions" m SET "quote_id" = q."id" FROM "quotes" q WHERE m."quote_id" IS NULL AND m."customer_id" = q."customer_id" AND m."notes" LIKE 'Selon devis ' || q."number" || '%';--> statement-breakpoint
UPDATE "messages" g SET "customer_id" = (SELECT c."id" FROM "customers" c WHERE lower(c."email") = lower(g."email") ORDER BY c."created_at" LIMIT 1) WHERE g."customer_id" IS NULL;
--> statement-breakpoint
UPDATE "requests" r SET "status" = 'devis_envoye' WHERE r."status" = 'attente_client' AND EXISTS (SELECT 1 FROM "quotes" q WHERE q."request_id" = r."id" AND q."status" IN ('envoye', 'negociation'));
