-- W-17 follow-up (approved by the PO, 9 Dec 2026): every session carries the policy it was made under.
-- A session made before migration 0010 has no policy; it could only be kept by a buyer and was never idle-limited.
-- Such sessions are ended here (their owners sign in again, which gives them the right policy), then the column becomes required.
DELETE FROM sesi WHERE kebijakan IS NULL;
ALTER TABLE sesi ALTER COLUMN kebijakan SET NOT NULL;
