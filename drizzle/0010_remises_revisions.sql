ALTER TABLE "invoices" ADD COLUMN "discount_pct" double precision;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "discount_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "discount_label" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "revisions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "discount_pct" double precision;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "discount_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "discount_label" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "revisions" jsonb DEFAULT '[]'::jsonb NOT NULL;