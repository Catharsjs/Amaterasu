CREATE TABLE "event_commitments" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_key" integer NOT NULL,
	"user_id" integer NOT NULL,
	"team_key" integer NOT NULL,
	"team_name" text NOT NULL,
	"rules_hash" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_members" ADD COLUMN "joined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "photo_url" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "telegram" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "discord" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_commitments" ADD CONSTRAINT "event_commitments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_commitments_user_unique" ON "event_commitments" USING btree ("event_key","user_id");
--> statement-breakpoint
UPDATE team_members SET joined_at=updated_at WHERE status='accepted';
--> statement-breakpoint
INSERT INTO event_commitments (event_key,user_id,team_key,team_name,rules_hash,accepted_at)
SELECT r.event_key,r.user_id,COALESCE(t.player_team_id,-t.id),t.name,r.rules_hash,r.accepted_at
FROM event_registrations r JOIN event_teams t ON t.id=r.team_id
WHERE t.status='confirmed' AND r.user_id IS NOT NULL
ON CONFLICT (event_key,user_id) DO NOTHING;
--> statement-breakpoint
DELETE FROM event_invitations WHERE team_id IN (SELECT id FROM event_teams WHERE status='pending');
--> statement-breakpoint
UPDATE event_teams SET status='cancelled' WHERE status='pending';
