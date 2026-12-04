ALTER TABLE "quotes" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "validated_by" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "validated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_validated_by_users_id_fk" FOREIGN KEY ("validated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_share_token_unique" UNIQUE("share_token");--> statement-breakpoint
UPDATE "quotes" SET "share_token" = replace(gen_random_uuid()::text, '-', '') WHERE "share_token" IS NULL;--> statement-breakpoint
UPDATE "invoices" SET "share_token" = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') WHERE "status" IN ('emise', 'partielle', 'payee') AND "share_token" IS NULL;
