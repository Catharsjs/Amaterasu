CREATE TABLE "event_registrations" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_key" integer NOT NULL,
	"event_id" integer,
	"user_id" integer,
	"submitted_by_id" integer,
	"team_id" integer,
	"mode" text NOT NULL,
	"game" text NOT NULL,
	"external_id" text,
	"player_snapshot" jsonb NOT NULL,
	"event_snapshot" jsonb NOT NULL,
	"rules_hash" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_registrations_mode" CHECK (("event_registrations"."mode" = 'solo' and "event_registrations"."team_id" is null) or ("event_registrations"."mode" = 'team' and "event_registrations"."team_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "event_teams" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_key" integer NOT NULL,
	"event_id" integer,
	"captain_id" integer,
	"name" text NOT NULL,
	"roster_size" integer NOT NULL,
	"event_snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_teams_roster_size" CHECK ("event_teams"."roster_size" between 1 and 10)
);
--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_event_id_site_content_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."site_content"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_submitted_by_id_users_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_team_id_event_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."event_teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_teams" ADD CONSTRAINT "event_teams_event_id_site_content_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."site_content"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_teams" ADD CONSTRAINT "event_teams_captain_id_users_id_fk" FOREIGN KEY ("captain_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_registrations_user_unique" ON "event_registrations" USING btree ("event_key","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_registrations_game_unique" ON "event_registrations" USING btree ("event_key","game","external_id");--> statement-breakpoint
CREATE INDEX "event_registrations_team_idx" ON "event_registrations" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "event_registrations_history_idx" ON "event_registrations" USING btree ("event_key","accepted_at");--> statement-breakpoint
CREATE INDEX "event_registrations_user_history_idx" ON "event_registrations" USING btree ("user_id","accepted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "event_teams_name_unique" ON "event_teams" USING btree ("event_key",lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "event_teams_event_idx" ON "event_teams" USING btree ("event_key");