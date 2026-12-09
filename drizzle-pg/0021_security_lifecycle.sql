-- Existing cookies are replaced by the production __Host- cookie; revoke old bearers.
DELETE FROM sessions;
ALTER TABLE sessions ADD COLUMN public_id text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '');
CREATE UNIQUE INDEX sessions_public_id_unique ON sessions(public_id);
CREATE INDEX sessions_user_idx ON sessions(user_id);
CREATE TABLE event_identity_commitments (
 event_key integer NOT NULL,
 subject text NOT NULL,
 team_key integer NOT NULL,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(event_key, subject)
);
CREATE UNIQUE INDEX event_identity_commitments_subject_idx ON event_identity_commitments(event_key, subject);
CREATE INDEX event_identity_commitments_expiry_idx ON event_identity_commitments(expires_at);

CREATE FUNCTION public.erase_account_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
 UPDATE public.admin_audit_logs SET actor_id=NULL, actor_name='Deleted account', actor_email=''
 WHERE actor_id=OLD.id OR lower(actor_email)=lower(OLD.email);
 UPDATE public.admin_audit_logs SET target_name='Deleted account', details='{}'::jsonb
 WHERE (target_kind IN ('users','members','user') AND target_id=OLD.id)
    OR position(lower(OLD.email) in lower(details::text))>0;
 RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.erase_account_audit() FROM PUBLIC;
CREATE TRIGGER erase_account_audit BEFORE DELETE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.erase_account_audit();

CREATE TABLE security_backfills (name text PRIMARY KEY);
