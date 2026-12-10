CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "card_embedding" (
	"card_id" uuid PRIMARY KEY NOT NULL,
	"model" text NOT NULL,
	"v" vector(512) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "card_embedding" ADD CONSTRAINT "card_embedding_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_embedding_v_idx" ON "card_embedding" USING hnsw ("v" vector_cosine_ops);