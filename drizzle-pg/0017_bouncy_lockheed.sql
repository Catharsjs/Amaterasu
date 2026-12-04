CREATE TABLE "team_invitation_limits" (
	"email" text PRIMARY KEY NOT NULL,
	"sent_at" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"user_id" integer,
	"email" text NOT NULL,
	"slot" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"player" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_members_slot_check" CHECK ("team_members"."slot" between 0 and 6)
);
--> statement-breakpoint
DROP TABLE "game_profiles" CASCADE;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_player_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."player_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_email_unique" ON "team_members" USING btree ("team_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_slot_unique" ON "team_members" USING btree ("team_id","slot");--> statement-breakpoint
CREATE INDEX "team_members_user_idx" ON "team_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "team_members_email_idx" ON "team_members" USING btree ("email");
--> statement-breakpoint
-- Carry over only consent attached to the current roster and the same verified account.
-- Historical event snapshots are preserved, but no longer grant team membership.
INSERT INTO team_members (team_id, user_id, email, slot, status, player)
SELECT t.id,
       CASE WHEN p.ordinality = 1 AND captain.email = lower(p.player->>'email') THEN captain.id ELSE accepted.user_id END,
       lower(p.player->>'email'), p.ordinality - 1,
       CASE WHEN (p.ordinality = 1 AND captain.email = lower(p.player->>'email')) OR accepted.user_id IS NOT NULL THEN 'accepted' ELSE 'pending' END,
       p.player
FROM player_teams t
CROSS JOIN LATERAL jsonb_array_elements(t.roster) WITH ORDINALITY AS p(player, ordinality)
LEFT JOIN users captain ON captain.id = t.captain_id AND captain.email_verified = true
LEFT JOIN LATERAL (
  SELECT i.user_id FROM event_invitations i
  JOIN event_teams et ON et.id = i.team_id AND et.player_team_id = t.id
  JOIN users u ON u.id = i.user_id AND u.email = i.email AND u.email_verified = true
  WHERE i.email = lower(p.player->>'email') AND i.status = 'accepted' AND i.player = p.player
  ORDER BY i.created_at DESC LIMIT 1
) accepted ON true
WHERE p.ordinality <= 7;
--> statement-breakpoint
-- Old pending applications must go through the new two-stage consent process.
DELETE FROM event_invitations WHERE team_id IN (SELECT id FROM event_teams WHERE status = 'pending');
--> statement-breakpoint
UPDATE event_teams SET status = 'cancelled' WHERE status = 'pending';
