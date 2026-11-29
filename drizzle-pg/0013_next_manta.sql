CREATE TABLE "user_public_ids" (
	"public_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "public_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Permanent reservation, including before the designated account is registered.
INSERT INTO public.user_public_ids (public_id) VALUES ('00000000');
--> statement-breakpoint
CREATE FUNCTION public.assign_user_public_id() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  candidate text;
  allocated text;
  random_value bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.public_id <> '' THEN
    IF NEW.public_id IS DISTINCT FROM OLD.public_id THEN
      RAISE EXCEPTION 'Public user ID is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF lower(btrim(NEW.email)) = 'dmytro.tarnavskyi.pro@gmail.com' THEN
    NEW.public_id := '00000000';
    RETURN NEW;
  END IF;

  -- Re-registration/upsert must keep the account's existing public ID.
  -- Hold the account stable against concurrent deletion/email changes.
  SELECT u.public_id INTO allocated FROM public.users u WHERE u.email = NEW.email FOR KEY SHARE;
  IF allocated IS NOT NULL AND allocated <> '' THEN
    NEW.public_id := allocated;
    RETURN NEW;
  END IF;

  FOR attempt IN 1..1000 LOOP
    -- First 32 UUID bits are random. Rejection avoids modulo bias.
    random_value := ('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint;
    IF random_value >= 4199999958 THEN CONTINUE; END IF;
    candidate := lpad((random_value % 99999999 + 1)::text, 8, '0');
    INSERT INTO public.user_public_ids (public_id) VALUES (candidate)
      ON CONFLICT DO NOTHING RETURNING public_id INTO allocated;
    IF allocated IS NOT NULL THEN
      NEW.public_id := allocated;
      RETURN NEW;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Unable to allocate a unique public user ID';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.assign_user_public_id() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON public.user_public_ids FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER users_assign_public_id
BEFORE INSERT OR UPDATE OF public_id, email ON public.users
FOR EACH ROW EXECUTE FUNCTION public.assign_user_public_id();
--> statement-breakpoint
UPDATE public.users SET public_id = '';
--> statement-breakpoint
CREATE UNIQUE INDEX "users_public_id_unique" ON "users" USING btree ("public_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_public_id_format" CHECK ("users"."public_id" ~ '^[0-9]{8}$');--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_reserved_public_id" CHECK (("users"."public_id" = '00000000') = (lower(btrim("users"."email")) = 'dmytro.tarnavskyi.pro@gmail.com'));
