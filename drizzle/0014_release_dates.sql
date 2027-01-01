CREATE TABLE "episode_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tmdb_id" integer NOT NULL,
	"season_number" integer NOT NULL,
	"episode_number" integer NOT NULL,
	"name" text,
	"air_date" date,
	"is_finale" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "episode_releases_tmdb_id_season_number_episode_number_unique" UNIQUE("tmdb_id","season_number","episode_number")
);
--> statement-breakpoint
CREATE TABLE "title_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tmdb_id" integer NOT NULL,
	"content_type" varchar(10) NOT NULL,
	"tmdb_status" varchar(50),
	"primary_date" date,
	"country_dates" jsonb,
	"announced_season" integer,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "title_releases_tmdb_id_content_type_unique" UNIQUE("tmdb_id","content_type")
);
--> statement-breakpoint
CREATE INDEX "episode_releases_tmdb_id_air_date_idx" ON "episode_releases" USING btree ("tmdb_id","air_date");