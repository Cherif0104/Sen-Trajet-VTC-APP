ALTER TABLE "invoices" ADD COLUMN "mission_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payables" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_share_token_unique" UNIQUE("share_token");--> statement-breakpoint
UPDATE "invoices" SET "share_token" = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') WHERE "status" IN ('emise', 'partielle', 'payee') AND "share_token" IS NULL;
