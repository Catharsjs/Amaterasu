DROP INDEX "event_teams_name_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "event_teams_name_unique" ON "event_teams" USING btree ("event_key",lower(btrim("name"))) WHERE "event_teams"."status" in ('pending', 'confirmed');
--> statement-breakpoint
UPDATE site_content SET data = jsonb_set(data, '{registrationMode}',
  CASE WHEN data->>'eventType' = 'tournament' OR
    (NOT (data ? 'eventType') AND (coalesce(data->>'prize', '') <> '' OR coalesce(data->>'gameLogoUrl', '') <> ''))
  THEN '"team"'::jsonb ELSE '"solo"'::jsonb END)
WHERE kind = 'events';
