CREATE TABLE "missing_owners" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"missing_since" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
CREATE INDEX "meetings_owner_idx" ON "meetings" USING btree ("owner_id","updated_at");