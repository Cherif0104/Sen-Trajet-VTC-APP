CREATE TABLE "accounting_closures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"closed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounting_closures_period_unique" UNIQUE("period")
);
--> statement-breakpoint
CREATE TABLE "accounting_openings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_code" text NOT NULL,
	"label" text NOT NULL,
	"debit" integer DEFAULT 0 NOT NULL,
	"credit" integer DEFAULT 0 NOT NULL,
	"entry_date" date NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parcel_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parcel_id" uuid NOT NULL,
	"status" text NOT NULL,
	"note" text,
	"by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parcels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"mission_id" uuid NOT NULL,
	"sender_name" text,
	"sender_phone" text NOT NULL,
	"recipient_name" text,
	"recipient_phone" text NOT NULL,
	"pickup_point" text,
	"destination_city" text NOT NULL,
	"destination_detail" text,
	"dest_lat" double precision,
	"dest_lng" double precision,
	"description" text,
	"pieces" integer DEFAULT 1 NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"payment_status" text DEFAULT 'paye' NOT NULL,
	"payment_method" text DEFAULT 'especes' NOT NULL,
	"intermediary_name" text,
	"intermediary_phone" text,
	"intermediary_commission" integer DEFAULT 0 NOT NULL,
	"photo_file_id" uuid,
	"proof_file_id" uuid,
	"status" text DEFAULT 'enregistre' NOT NULL,
	"delivered_at" timestamp with time zone,
	"delivered_to" text,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parcels_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "parcel_id" uuid;--> statement-breakpoint
ALTER TABLE "mission_revenues" ADD COLUMN "parcel_id" uuid;--> statement-breakpoint
ALTER TABLE "accounting_closures" ADD CONSTRAINT "accounting_closures_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_openings" ADD CONSTRAINT "accounting_openings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcel_events" ADD CONSTRAINT "parcel_events_parcel_id_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."parcels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcel_events" ADD CONSTRAINT "parcel_events_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_photo_file_id_files_id_fk" FOREIGN KEY ("photo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_proof_file_id_files_id_fk" FOREIGN KEY ("proof_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "parcels_mission_idx" ON "parcels" USING btree ("mission_id");--> statement-breakpoint
CREATE INDEX "parcels_recipient_phone_idx" ON "parcels" USING btree ("recipient_phone");--> statement-breakpoint
CREATE INDEX "parcels_sender_phone_idx" ON "parcels" USING btree ("sender_phone");--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_parcel_id_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."parcels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_revenues" ADD CONSTRAINT "mission_revenues_parcel_id_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."parcels"("id") ON DELETE set null ON UPDATE no action;