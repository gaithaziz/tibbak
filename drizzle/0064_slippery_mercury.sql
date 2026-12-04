ALTER TABLE "body_findings" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "body_findings" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "body_findings" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "dental_chart_entries" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dental_chart_entries" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "dental_chart_entries" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "exercise_assignments" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exercise_assignments" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "exercise_assignments" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "form_entries" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "form_entries" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "form_entries" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "plan_items" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "plan_items" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "plan_items" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "tracked_measurements" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tracked_measurements" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "tracked_measurements" ADD COLUMN "delete_reason" text;--> statement-breakpoint
ALTER TABLE "treatment_plans" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "treatment_plans" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "treatment_plans" ADD COLUMN "delete_reason" text;