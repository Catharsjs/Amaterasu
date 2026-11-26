CREATE TABLE "site_analytics" (
	"id" text PRIMARY KEY NOT NULL,
	"visitor_id" text NOT NULL,
	"path" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_analytics_kind" CHECK ("site_analytics"."kind" in ('page_view', 'registration_success'))
);
--> statement-breakpoint
CREATE INDEX "site_analytics_created_idx" ON "site_analytics" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "site_analytics_path_created_idx" ON "site_analytics" USING btree ("path","created_at");--> statement-breakpoint
CREATE INDEX "site_analytics_visitor_created_idx" ON "site_analytics" USING btree ("visitor_id","created_at");