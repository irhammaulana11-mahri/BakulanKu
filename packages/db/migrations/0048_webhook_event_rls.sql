-- webhook_event was the one table in the public schema without Row-Level Security, and the app role could read and write it (audit of
-- 15 Des 2026, DB-01). Nothing uses it yet: payment webhooks are not built (W-08). Until they are, it is closed to the app role, so that
-- a future route that starts writing to it has to choose its own access model (RLS policy or a SECURITY DEFINER function), in review.
ALTER TABLE webhook_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON webhook_event FROM bakulanku_app;
