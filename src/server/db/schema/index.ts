// Core tenancy tables. Feature tables (appointments, invoices, …) are added with their features,
// each with clinic_id + tenantIsolation() and an isolation test (CLAUDE.md › Non-negotiables).
export * from "./auth";
export * from "./clinics";
export * from "./audit";
export * from "./services";
export * from "./appointments";
export * from "./billing";
export * from "./clinical";
export * from "./messages";
export * from "./platform";
