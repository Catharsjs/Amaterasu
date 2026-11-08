-- Existing accounts are preserved. Resolve duplicate nicknames before applying this migration.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE btrim(nickname) <> '' GROUP BY lower(btrim(nickname)) HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate nicknames exist (ignoring case). Resolve them before applying nickname uniqueness.';
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX "users_nickname_unique" ON "users" USING btree (lower(btrim("nickname"))) WHERE btrim("users"."nickname") <> '';--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_first_name_length" CHECK (char_length("users"."first_name") <= 50);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_last_name_length" CHECK (char_length("users"."last_name") <= 50);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_nickname_length" CHECK (char_length("users"."nickname") <= 24);