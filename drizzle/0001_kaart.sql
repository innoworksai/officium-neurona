CREATE TABLE "afdelingen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"naam" text NOT NULL,
	"doel" text DEFAULT '' NOT NULL,
	"eigenaar_id" uuid,
	"volgorde" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "afdelingen_tenant_naam" UNIQUE("tenant_id","naam")
);
--> statement-breakpoint
CREATE TABLE "koers" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mensen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"naam" text NOT NULL,
	"functie" text DEFAULT '' NOT NULL,
	"email" text,
	"vaardigheden" text[] DEFAULT '{}' NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mensen_tenant_naam" UNIQUE("tenant_id","naam")
);
--> statement-breakpoint
CREATE TABLE "processen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"afdeling_id" uuid NOT NULL,
	"titel" text NOT NULL,
	"aanleiding" text DEFAULT '' NOT NULL,
	"resultaat" text DEFAULT '' NOT NULL,
	"frequentie" text DEFAULT 'soms' NOT NULL,
	"eigenaar_id" uuid,
	"kenners" uuid[] DEFAULT '{}' NOT NULL,
	"stappen" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"kansen" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"toelichting" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "processen_tenant_afdeling_titel" UNIQUE("tenant_id","afdeling_id","titel")
);
--> statement-breakpoint
CREATE TABLE "systemen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"naam" text NOT NULL,
	"soort" text DEFAULT '' NOT NULL,
	"eigenaar_id" uuid,
	"data" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "systemen_tenant_naam" UNIQUE("tenant_id","naam")
);
--> statement-breakpoint
ALTER TABLE "notes" drop column "fts";--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "fts" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(body, '') || ' ' || coalesce(frontmatter ->> 'name', '') || ' ' || coalesce(frontmatter ->> 'description', ''))) STORED;--> statement-breakpoint
ALTER TABLE "afdelingen" ADD CONSTRAINT "afdelingen_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "afdelingen" ADD CONSTRAINT "afdelingen_eigenaar_id_mensen_id_fk" FOREIGN KEY ("eigenaar_id") REFERENCES "public"."mensen"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koers" ADD CONSTRAINT "koers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensen" ADD CONSTRAINT "mensen_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensen" ADD CONSTRAINT "mensen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processen" ADD CONSTRAINT "processen_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processen" ADD CONSTRAINT "processen_afdeling_id_afdelingen_id_fk" FOREIGN KEY ("afdeling_id") REFERENCES "public"."afdelingen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processen" ADD CONSTRAINT "processen_eigenaar_id_mensen_id_fk" FOREIGN KEY ("eigenaar_id") REFERENCES "public"."mensen"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "systemen" ADD CONSTRAINT "systemen_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "systemen" ADD CONSTRAINT "systemen_eigenaar_id_mensen_id_fk" FOREIGN KEY ("eigenaar_id") REFERENCES "public"."mensen"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "processen_tenant_idx" ON "processen" USING btree ("tenant_id");