CREATE TABLE "market_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"unit" text NOT NULL,
	"origin" text,
	"destination" text,
	"vehicle_type" text,
	"min_price" integer NOT NULL,
	"max_price" integer NOT NULL,
	"pro_discount_pct" integer DEFAULT 10 NOT NULL,
	"source" text,
	"observed_at" date,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "market_rates" ADD CONSTRAINT "market_rates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;