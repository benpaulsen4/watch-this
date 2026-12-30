CREATE TABLE "list_invite_uses" (
	"invite_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_invite_uses_invite_id_user_id_pk" PRIMARY KEY("invite_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "list_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"token" varchar(32) NOT NULL,
	"permission_level" varchar(20) NOT NULL,
	"max_uses" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_invites_token_unique" UNIQUE("token"),
	CONSTRAINT "list_invites_max_uses_check" CHECK ("list_invites"."max_uses" BETWEEN 1 AND 25)
);
--> statement-breakpoint
ALTER TABLE "list_invite_uses" ADD CONSTRAINT "list_invite_uses_invite_id_list_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."list_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_invite_uses" ADD CONSTRAINT "list_invite_uses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_invites" ADD CONSTRAINT "list_invites_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_invite_uses_user_id_idx" ON "list_invite_uses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "list_invites_list_id_idx" ON "list_invites" USING btree ("list_id");