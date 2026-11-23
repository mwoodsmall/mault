ALTER TABLE "bin_sets" ADD COLUMN "external_lookup_url" text;--> statement-breakpoint
ALTER TABLE "bin_sets" ADD COLUMN "external_lookup_secret" text;--> statement-breakpoint
ALTER TABLE "bin_sets" ADD COLUMN "external_lookup_timeout_ms" integer DEFAULT 1000 NOT NULL;--> statement-breakpoint
ALTER TABLE "bin_sets" ADD COLUMN "external_lookup_fields" jsonb DEFAULT '[]'::jsonb NOT NULL;