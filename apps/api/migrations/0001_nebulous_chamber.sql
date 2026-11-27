CREATE TABLE "learners" (
	"learner_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mastery_evidence" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"session_id" text NOT NULL,
	"scene_id" text NOT NULL,
	"stage" text NOT NULL,
	"word" text NOT NULL,
	"correct" boolean NOT NULL,
	"response_latency_ms" integer NOT NULL,
	"had_fallback" boolean NOT NULL,
	"fallback_level" integer NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit_counters" (
	"bucket" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"scope_value" text NOT NULL,
	"metric" text NOT NULL,
	"window_key" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scene_progress" (
	"learner_id" text NOT NULL,
	"scene_id" text NOT NULL,
	"group_index" integer DEFAULT 1 NOT NULL,
	"word_index" integer DEFAULT 0 NOT NULL,
	"current_word" text NOT NULL,
	"stage" text DEFAULT 'scene_priming' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_progress_learner_id_scene_id_pk" PRIMARY KEY("learner_id","scene_id")
);
--> statement-breakpoint
CREATE TABLE "session_events" (
	"session_id" text NOT NULL,
	"seq" integer NOT NULL,
	"type" text NOT NULL,
	"event" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_events_session_id_seq_pk" PRIMARY KEY("session_id","seq")
);
--> statement-breakpoint
CREATE TABLE "session_summaries" (
	"session_id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"visited_scenes" jsonb NOT NULL,
	"struggling_words" jsonb NOT NULL,
	"fallback_count" integer NOT NULL,
	"user_choice" text NOT NULL,
	"emotional_signal" text NOT NULL,
	"words_mastered" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"session_id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"scene_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"ip" text,
	"turn_count" integer DEFAULT 0 NOT NULL,
	"last_event_seq" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "telemetry_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"event" text NOT NULL,
	"session_id" text,
	"learner_id" text,
	"value" double precision,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_learner_id_learners_learner_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."learners"("learner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mastery_evidence_learner_word_stage_idx" ON "mastery_evidence" USING btree ("learner_id","word","stage");--> statement-breakpoint
CREATE INDEX "mastery_evidence_session_idx" ON "mastery_evidence" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "rate_limit_scope_idx" ON "rate_limit_counters" USING btree ("scope","scope_value","metric");--> statement-breakpoint
CREATE INDEX "sessions_learner_started_idx" ON "sessions" USING btree ("learner_id","started_at");--> statement-breakpoint
CREATE INDEX "sessions_ip_started_idx" ON "sessions" USING btree ("ip","started_at");--> statement-breakpoint
CREATE INDEX "telemetry_event_recorded_idx" ON "telemetry_events" USING btree ("event","recorded_at");