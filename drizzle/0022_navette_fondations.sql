CREATE TABLE "nav_booking_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"note" text,
	"by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nav_booking_seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"departure_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"seat_number" integer NOT NULL,
	"status" text DEFAULT 'verrouille' NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nav_booking_seats_number_chk" CHECK ("nav_booking_seats"."seat_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "nav_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"user_id" uuid,
	"customer_id" uuid,
	"departure_id" uuid NOT NULL,
	"board_stop_id" uuid NOT NULL,
	"alight_stop_id" uuid NOT NULL,
	"seats" integer NOT NULL,
	"unit_price" integer NOT NULL,
	"total" integer NOT NULL,
	"passenger_name" text NOT NULL,
	"passenger_phone" text,
	"status" text DEFAULT 'en_attente_paiement' NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"idempotency_key" text NOT NULL,
	"created_by" uuid,
	"confirmed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nav_bookings_reference_unique" UNIQUE("reference"),
	CONSTRAINT "nav_bookings_seats_chk" CHECK ("nav_bookings"."seats" between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "nav_departures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"line_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"schedule_id" uuid,
	"service_date" date NOT NULL,
	"departure_at" timestamp with time zone NOT NULL,
	"vehicle_id" uuid,
	"driver_id" uuid,
	"capacity" integer DEFAULT 0 NOT NULL,
	"price" integer NOT NULL,
	"status" text DEFAULT 'planifie' NOT NULL,
	"notes" text,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"closing_notes" text,
	"actual_departure_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nav_departures_reference_unique" UNIQUE("reference"),
	CONSTRAINT "nav_departures_capacity_chk" CHECK ("nav_departures"."capacity" >= 0),
	CONSTRAINT "nav_departures_direction_chk" CHECK ("nav_departures"."direction" in ('aller', 'retour'))
);
--> statement-breakpoint
CREATE TABLE "nav_line_stops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"line_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"stop_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"offset_minutes" integer,
	"pickup" boolean DEFAULT true NOT NULL,
	"dropoff" boolean DEFAULT true NOT NULL,
	CONSTRAINT "nav_line_stops_direction_chk" CHECK ("nav_line_stops"."direction" in ('aller', 'retour'))
);
--> statement-breakpoint
CREATE TABLE "nav_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"outbound_label" text NOT NULL,
	"return_label" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nav_lines_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "nav_payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'XOF' NOT NULL,
	"status" text DEFAULT 'en_attente' NOT NULL,
	"idempotency_key" text NOT NULL,
	"method" text,
	"external_reference" text,
	"confirmed_via" text,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nav_payment_transactions_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "nav_payment_tx_amount_chk" CHECK ("nav_payment_transactions"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "nav_payment_webhooks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"signature_valid" boolean NOT NULL,
	"payload" jsonb,
	"processed_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nav_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"line_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"departure_time" text NOT NULL,
	"weekdays" text DEFAULT '1234567' NOT NULL,
	"price" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nav_schedules_price_chk" CHECK ("nav_schedules"."price" >= 0),
	CONSTRAINT "nav_schedules_time_chk" CHECK ("nav_schedules"."departure_time" ~ '^[0-2][0-9]:[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "nav_stops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"zone" text,
	"instructions" text,
	"kind" text DEFAULT 'regulier' NOT NULL,
	"status" text DEFAULT 'actif' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nav_ticket_validations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid,
	"departure_id" uuid NOT NULL,
	"by_user_id" uuid,
	"method" text NOT NULL,
	"result" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nav_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"departure_id" uuid NOT NULL,
	"seat_number" integer NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'valide' NOT NULL,
	"used_at" timestamp with time zone,
	"used_by" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nav_tickets_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone_e164" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "pin_hash" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "pin_failed_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "pin_locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "authorized_capacity" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "capacity_source" text;--> statement-breakpoint
ALTER TABLE "nav_booking_history" ADD CONSTRAINT "nav_booking_history_booking_id_nav_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."nav_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_booking_history" ADD CONSTRAINT "nav_booking_history_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_booking_seats" ADD CONSTRAINT "nav_booking_seats_departure_id_nav_departures_id_fk" FOREIGN KEY ("departure_id") REFERENCES "public"."nav_departures"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_booking_seats" ADD CONSTRAINT "nav_booking_seats_booking_id_nav_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."nav_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_bookings" ADD CONSTRAINT "nav_bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_bookings" ADD CONSTRAINT "nav_bookings_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_bookings" ADD CONSTRAINT "nav_bookings_departure_id_nav_departures_id_fk" FOREIGN KEY ("departure_id") REFERENCES "public"."nav_departures"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_bookings" ADD CONSTRAINT "nav_bookings_board_stop_id_nav_stops_id_fk" FOREIGN KEY ("board_stop_id") REFERENCES "public"."nav_stops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_bookings" ADD CONSTRAINT "nav_bookings_alight_stop_id_nav_stops_id_fk" FOREIGN KEY ("alight_stop_id") REFERENCES "public"."nav_stops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_bookings" ADD CONSTRAINT "nav_bookings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_departures" ADD CONSTRAINT "nav_departures_line_id_nav_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."nav_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_departures" ADD CONSTRAINT "nav_departures_schedule_id_nav_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."nav_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_departures" ADD CONSTRAINT "nav_departures_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_departures" ADD CONSTRAINT "nav_departures_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_departures" ADD CONSTRAINT "nav_departures_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_line_stops" ADD CONSTRAINT "nav_line_stops_line_id_nav_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."nav_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_line_stops" ADD CONSTRAINT "nav_line_stops_stop_id_nav_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."nav_stops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_payment_transactions" ADD CONSTRAINT "nav_payment_transactions_booking_id_nav_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."nav_bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_payment_transactions" ADD CONSTRAINT "nav_payment_transactions_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_schedules" ADD CONSTRAINT "nav_schedules_line_id_nav_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."nav_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_ticket_validations" ADD CONSTRAINT "nav_ticket_validations_ticket_id_nav_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."nav_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_ticket_validations" ADD CONSTRAINT "nav_ticket_validations_departure_id_nav_departures_id_fk" FOREIGN KEY ("departure_id") REFERENCES "public"."nav_departures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_ticket_validations" ADD CONSTRAINT "nav_ticket_validations_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_tickets" ADD CONSTRAINT "nav_tickets_booking_id_nav_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."nav_bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_tickets" ADD CONSTRAINT "nav_tickets_departure_id_nav_departures_id_fk" FOREIGN KEY ("departure_id") REFERENCES "public"."nav_departures"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nav_tickets" ADD CONSTRAINT "nav_tickets_used_by_users_id_fk" FOREIGN KEY ("used_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "nav_booking_history_booking_idx" ON "nav_booking_history" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_booking_seats_active_idx" ON "nav_booking_seats" USING btree ("departure_id","seat_number") WHERE "nav_booking_seats"."status" in ('verrouille', 'confirme');--> statement-breakpoint
CREATE INDEX "nav_booking_seats_booking_idx" ON "nav_booking_seats" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_bookings_idem_idx" ON "nav_bookings" USING btree ("created_by","idempotency_key");--> statement-breakpoint
CREATE INDEX "nav_bookings_departure_idx" ON "nav_bookings" USING btree ("departure_id");--> statement-breakpoint
CREATE INDEX "nav_bookings_user_idx" ON "nav_bookings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "nav_bookings_status_idx" ON "nav_bookings" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_departures_slot_idx" ON "nav_departures" USING btree ("line_id","direction","departure_at");--> statement-breakpoint
CREATE INDEX "nav_departures_date_idx" ON "nav_departures" USING btree ("service_date");--> statement-breakpoint
CREATE INDEX "nav_departures_vehicle_idx" ON "nav_departures" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "nav_departures_driver_idx" ON "nav_departures" USING btree ("driver_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_line_stops_pos_idx" ON "nav_line_stops" USING btree ("line_id","direction","position");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_line_stops_stop_idx" ON "nav_line_stops" USING btree ("line_id","direction","stop_id");--> statement-breakpoint
CREATE INDEX "nav_payment_tx_booking_idx" ON "nav_payment_transactions" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_payment_tx_external_idx" ON "nav_payment_transactions" USING btree ("method","external_reference") WHERE "nav_payment_transactions"."external_reference" is not null and "nav_payment_transactions"."status" = 'confirme';--> statement-breakpoint
CREATE UNIQUE INDEX "nav_payment_webhooks_event_idx" ON "nav_payment_webhooks" USING btree ("provider","event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_schedules_time_idx" ON "nav_schedules" USING btree ("line_id","direction","departure_time");--> statement-breakpoint
CREATE INDEX "nav_ticket_validations_departure_idx" ON "nav_ticket_validations" USING btree ("departure_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_tickets_seat_idx" ON "nav_tickets" USING btree ("departure_id","seat_number") WHERE "nav_tickets"."status" in ('valide', 'utilise');--> statement-breakpoint
CREATE INDEX "nav_tickets_booking_idx" ON "nav_tickets" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_e164_idx" ON "users" USING btree ("phone_e164") WHERE "users"."phone_e164" is not null;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_authorized_capacity_chk" CHECK ("vehicles"."authorized_capacity" is null or "vehicles"."authorized_capacity" between 1 and 80);