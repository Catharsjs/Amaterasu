CREATE TABLE "event_invitations" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_key" integer NOT NULL,
	"team_id" integer NOT NULL,
	"email" text NOT NULL,
	"user_id" integer,
	"slot" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"player" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_invitations_slot" CHECK ("event_invitations"."slot" between 0 and 6)
);
--> statement-breakpoint
CREATE TABLE "player_teams" (
	"id" serial PRIMARY KEY NOT NULL,
	"captain_id" integer,
	"name" text NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"roster" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_teams" ADD COLUMN "player_team_id" integer;--> statement-breakpoint
ALTER TABLE "event_teams" ADD COLUMN "status" text DEFAULT 'confirmed' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_teams" ADD COLUMN "logo_url" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_team_id_event_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."event_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_teams" ADD CONSTRAINT "player_teams_captain_id_users_id_fk" FOREIGN KEY ("captain_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_invitations_team_email_unique" ON "event_invitations" USING btree ("team_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "event_invitations_team_slot_unique" ON "event_invitations" USING btree ("team_id","slot");--> statement-breakpoint
CREATE INDEX "event_invitations_email_idx" ON "event_invitations" USING btree ("email");--> statement-breakpoint
CREATE INDEX "event_invitations_event_idx" ON "event_invitations" USING btree ("event_key");--> statement-breakpoint
ALTER TABLE "event_teams" ADD CONSTRAINT "event_teams_player_team_id_player_teams_id_fk" FOREIGN KEY ("player_team_id") REFERENCES "public"."player_teams"("id") ON DELETE set null ON UPDATE no action;