ALTER TABLE "packages" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "plan_title" text;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "bill_mode" text DEFAULT 'upfront' NOT NULL;