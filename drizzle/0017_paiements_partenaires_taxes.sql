ALTER TABLE "owners" ADD COLUMN "vat_rate" integer;--> statement-breakpoint
ALTER TABLE "owners" ADD COLUMN "withholding_pct" integer;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "base_amount" integer;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "tax_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "withholding_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "vat_rate" integer;