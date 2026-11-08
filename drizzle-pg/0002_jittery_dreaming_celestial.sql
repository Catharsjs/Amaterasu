CREATE TABLE "site_content" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"visible" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "site_content" ("kind", "data", "sort_order") VALUES
('team', '{"name":"Dmytro Tarnavskyi","roleUk":"CEO","roleEn":"CEO","code":"DT","imageUrl":"","url":""}', 0),
('settings', '{"name":"Discord","url":"https://discord.gg/Xgzv2ChtQt"}', 0),
('settings', '{"name":"Telegram","url":"https://t.me/tgamaterasu"}', 1),
('settings', '{"name":"YouTube","url":"https://www.youtube.com/@Catharsis_Dota"}', 2),
('settings', '{"name":"TikTok","url":"https://www.tiktok.com/@catharsis_dota"}', 3),
('settings', '{"name":"Twitch","url":"https://www.twitch.tv/catharsis_dota"}', 4),
('settings', '{"name":"Contact","url":"mailto:dmytro.tarnavskyi.pro@gmail.com"}', 5);
