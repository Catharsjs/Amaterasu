ALTER TABLE "users" DROP CONSTRAINT "users_first_name_length";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_last_name_length";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_first_name_length" CHECK (char_length("users"."first_name") <= 30);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_last_name_length" CHECK (char_length("users"."last_name") <= 30);