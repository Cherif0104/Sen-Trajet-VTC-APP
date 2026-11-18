CREATE TABLE "destinations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"region" text,
	"kind" text DEFAULT 'ville' NOT NULL,
	"headline" text NOT NULL,
	"intro" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"use_cases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"nearby" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"seo_title" text,
	"seo_description" text,
	"is_published" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"contract_id" uuid,
	"kind" text DEFAULT 'loyer' NOT NULL,
	"label" text NOT NULL,
	"due_date" date NOT NULL,
	"amount" integer NOT NULL,
	"status" text DEFAULT 'a_payer' NOT NULL,
	"paid_at" date,
	"method" text,
	"expense_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"kind" text DEFAULT 'actualite' NOT NULL,
	"title" text NOT NULL,
	"excerpt" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"cover_url" text,
	"sponsor" text,
	"cta_label" text,
	"cta_href" text,
	"is_published" boolean DEFAULT false NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"expires_at" date,
	"author_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'autre' NOT NULL,
	"contact_name" text,
	"phone" text,
	"email" text,
	"city" text,
	"address" text,
	"ninea" text,
	"rccm" text,
	"payment_terms" text,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "deposit" integer;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "payment_day" integer;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "late_penalty_per_day" integer;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "usage_zone" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "ownership" text DEFAULT 'propre' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "vin" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "first_registration_date" date;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "inspection_expires_at" date;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "insurance_expires_at" date;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "has_gps" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payables" ADD CONSTRAINT "payables_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payables" ADD CONSTRAINT "payables_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "destinations_slug_idx" ON "destinations" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "payables_due_idx" ON "payables" USING btree ("status","due_date");--> statement-breakpoint
CREATE UNIQUE INDEX "posts_slug_idx" ON "posts" USING btree ("slug");--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;