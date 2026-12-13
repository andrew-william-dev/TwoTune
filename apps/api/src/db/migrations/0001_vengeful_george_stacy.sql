ALTER TABLE "collections" ADD COLUMN "banner_image_url" text;--> statement-breakpoint
ALTER TABLE "collections" ADD COLUMN "banner_image_data" "bytea";--> statement-breakpoint
ALTER TABLE "collections" ADD COLUMN "banner_image_content_type" text;