CREATE TABLE "catalog_views" (
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "catalog_views_day_kind_key_pk" PRIMARY KEY("day","kind","key")
);
--> statement-breakpoint
CREATE TABLE "vehicle_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"mission_id" uuid,
	"customer_id" uuid,
	"user_id" uuid,
	"author_name" text NOT NULL,
	"ratings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"vehicle_rating" double precision NOT NULL,
	"service_rating" integer,
	"driver_rating" integer,
	"comment" text,
	"verified" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'en_attente' NOT NULL,
	"report_count" integer DEFAULT 0 NOT NULL,
	"last_report_reason" text,
	"moderated_by" uuid,
	"moderated_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_unavailability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"reason" text DEFAULT 'autre' NOT NULL,
	"customer_id" uuid,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "features" ADD COLUMN "group" text DEFAULT 'confort' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_images" ADD COLUMN "caption" text;--> statement-breakpoint
ALTER TABLE "vehicle_images" ADD COLUMN "view" text;--> statement-breakpoint
ALTER TABLE "vehicle_images" ADD COLUMN "is_illustration" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "circulation_year" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "body_type" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "engine" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "drivetrain" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "interior_color" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "drivers_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "luggage_count" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "trunk_capacity" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "payload_kg" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "cargo_volume_m3" double precision;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "length_mm" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "width_mm" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "height_mm" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "weight_kg" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "comfort_level" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "service_types" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "videos" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "price_hour" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "price_half_day" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "price_trip" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "prices_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "min_duration" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "included_km" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "extra_km_price" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "overage_terms" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "booking_terms" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "deposit_pct" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "extra_fees" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "price_includes" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "available_from" date;--> statement-breakpoint
ALTER TABLE "vehicle_reviews" ADD CONSTRAINT "vehicle_reviews_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_reviews" ADD CONSTRAINT "vehicle_reviews_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_reviews" ADD CONSTRAINT "vehicle_reviews_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_reviews" ADD CONSTRAINT "vehicle_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_reviews" ADD CONSTRAINT "vehicle_reviews_moderated_by_users_id_fk" FOREIGN KEY ("moderated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_unavailability" ADD CONSTRAINT "vehicle_unavailability_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_unavailability" ADD CONSTRAINT "vehicle_unavailability_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_unavailability" ADD CONSTRAINT "vehicle_unavailability_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_reviews_mission_idx" ON "vehicle_reviews" USING btree ("mission_id");--> statement-breakpoint
CREATE INDEX "vehicle_reviews_vehicle_idx" ON "vehicle_reviews" USING btree ("vehicle_id","status");--> statement-breakpoint
CREATE INDEX "vehicle_unavailability_vehicle_idx" ON "vehicle_unavailability" USING btree ("vehicle_id","start_date");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "features" SET "group" = 'technologie' WHERE "slug" IN ('bluetooth', 'ports-usb', 'usb-c', 'prises-electriques', 'wifi', 'ecran-multimedia', 'gps', 'systeme-audio', 'camera-recul', 'ecran-passagers');--> statement-breakpoint
UPDATE "features" SET "group" = 'securite' WHERE "slug" IN ('abs', 'airbags', 'esp', 'ceintures', 'capteurs-stationnement', 'controle-stabilite', 'assistance-freinage', 'securite-specifique');--> statement-breakpoint
UPDATE "features" SET "group" = 'praticite' WHERE "slug" IN ('porte-bagages', 'acces-facilite', 'marchepieds', 'acces-pmr', 'chauffeur-disponible');--> statement-breakpoint
UPDATE "vehicle_images" SET "is_illustration" = true WHERE "url" LIKE '/images/%';
