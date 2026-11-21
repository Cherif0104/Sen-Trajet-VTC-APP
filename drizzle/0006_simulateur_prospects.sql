CREATE TABLE "pricing_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"vehicle_cost_per_day" integer NOT NULL,
	"driver_cost_per_day" integer DEFAULT 0 NOT NULL,
	"fuel_cost_per_km" double precision NOT NULL,
	"maintenance_cost_per_km" double precision DEFAULT 0 NOT NULL,
	"included_km_per_day_dakar" integer,
	"included_km_per_day_outside" integer,
	"extra_km_price" integer,
	"min_margin_pct" integer DEFAULT 20 NOT NULL,
	"target_margin_pct" integer DEFAULT 30 NOT NULL,
	"notes" text,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pricing_profiles_vehicle_id_unique" UNIQUE("vehicle_id")
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "status" text DEFAULT 'prospect' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "schedule" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "pricing" jsonb;--> statement-breakpoint
ALTER TABLE "pricing_profiles" ADD CONSTRAINT "pricing_profiles_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_profiles" ADD CONSTRAINT "pricing_profiles_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "customers" c SET "status" = 'client' WHERE EXISTS (SELECT 1 FROM "quotes" q WHERE q."customer_id" = c."id" AND q."status" = 'accepte') OR EXISTS (SELECT 1 FROM "invoices" i WHERE i."customer_id" = c."id" AND i."status" IN ('emise', 'partielle', 'payee')) OR EXISTS (SELECT 1 FROM "missions" m WHERE m."customer_id" = c."id" AND m."status" IN ('en_cours', 'terminee'));
