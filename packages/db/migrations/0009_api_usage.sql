CREATE TABLE "api_usage" (
	"hour" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "api_usage_hour_source_pk" PRIMARY KEY("hour","source")
);
