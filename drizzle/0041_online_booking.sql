ALTER TABLE "patients" ADD COLUMN "online_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "pending_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "manage_token_hash" text;--> statement-breakpoint
CREATE INDEX "appointments_manage_token_idx" ON "appointments" USING btree ("manage_token_hash");