ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_appointment_uq";--> statement-breakpoint
ALTER TABLE "invoice_items" ADD COLUMN "extra" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_items_visit_uq" ON "invoice_items" USING btree ("appointment_id") WHERE not "invoice_items"."extra";