ALTER TABLE "news_posts" ADD COLUMN "translation_source_hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "news_posts" ADD COLUMN "translation_result_hash" text DEFAULT '' NOT NULL;