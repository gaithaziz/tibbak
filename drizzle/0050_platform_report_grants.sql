-- Super-admin reports (docs/PLANS-PRO-ADMIN-PLAN.md, phase 3): counts only. The platform role may read when and how an
-- appointment was made and its status, a reminder's status and times, and when a patient record was created; never a
-- patient, a name, a phone, a note or a message text.
GRANT SELECT ("clinic_id", "created_at", "starts_at", "source", "status", "deleted_at") ON "appointments" TO platform_admin;--> statement-breakpoint
GRANT SELECT ("clinic_id", "status", "sent_at", "created_at") ON "messages" TO platform_admin;--> statement-breakpoint
GRANT SELECT ("created_at") ON "patients" TO platform_admin;
