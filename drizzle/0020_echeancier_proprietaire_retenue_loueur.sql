ALTER TABLE "payables" ALTER COLUMN "supplier_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payables" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "payables" ADD COLUMN "payment_id" uuid;--> statement-breakpoint
ALTER TABLE "payables" ADD COLUMN "withholding_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "withholding_pct" integer;--> statement-breakpoint
ALTER TABLE "payables" ADD CONSTRAINT "payables_owner_id_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."owners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payables" ADD CONSTRAINT "payables_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payables" ADD CONSTRAINT "payables_party_check" CHECK ("supplier_id" IS NOT NULL OR "owner_id" IS NOT NULL);
