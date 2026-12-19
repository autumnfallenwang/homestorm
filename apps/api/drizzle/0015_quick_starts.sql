CREATE TABLE "quick_starts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"when" text DEFAULT '' NOT NULL,
	"answer_length" text NOT NULL,
	"web_access" text NOT NULL,
	"code_access" text NOT NULL,
	"seats" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quick_starts_answer_length_valid" CHECK ("quick_starts"."answer_length" IN ('concise', 'detailed')),
	CONSTRAINT "quick_starts_web_access_valid" CHECK ("quick_starts"."web_access" IN ('off', 'on', 'must')),
	CONSTRAINT "quick_starts_code_access_valid" CHECK ("quick_starts"."code_access" IN ('off', 'on'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "quick_starts_owner_name_idx" ON "quick_starts" USING btree ("owner_id",lower("name"));