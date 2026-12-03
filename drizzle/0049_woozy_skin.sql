ALTER TABLE "clinics" ADD COLUMN "contact_phone" text;--> statement-breakpoint
CREATE POLICY "appointments_platform_count" ON "appointments" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);--> statement-breakpoint
CREATE POLICY "messages_platform_count" ON "messages" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);