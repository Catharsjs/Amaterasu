import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    // Assigned by the database trigger; numeric primary keys stay internal.
    publicId: text("public_id").notNull().default(""),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    displayName: text("display_name").notNull(),
    firstName: text("first_name").notNull().default(""),
    lastName: text("last_name").notNull().default(""),
    nickname: text("nickname").notNull().default(""),
    avatarKey: text("avatar_key").notNull().default(""),
    photoUrl: text("photo_url").notNull().default(""),
    telegram: text("telegram").notNull().default(""),
    discord: text("discord").notNull().default(""),
    mfaSecret: text("mfa_secret"),
    mfaPendingSecret: text("mfa_pending_secret"),
    mfaPendingExpires: timestamp("mfa_pending_expires", { withTimezone: true }),
    mfaCounter: integer("mfa_counter").notNull().default(-1),
    mfaRecoveryHashes: jsonb("mfa_recovery_hashes").$type<string[]>().notNull().default([]),
    role: text("role", { enum: ["user", "editor", "admin"] })
      .notNull()
      .default("user"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("users_email_unique").on(table.email),
    uniqueIndex("users_public_id_unique").on(table.publicId),
    check("users_public_id_format", sql`${table.publicId} ~ '^[0-9]{8}$'`),
    check(
      "users_reserved_public_id",
      sql`(${table.publicId} = '00000000') = (lower(btrim(${table.email})) = 'dmytro.tarnavskyi.pro@gmail.com')`,
    ),
    uniqueIndex("users_nickname_unique")
      .on(sql`lower(btrim(${table.nickname}))`)
      .where(sql`btrim(${table.nickname}) <> ''`),
    check("users_first_name_length", sql`char_length(${table.firstName}) <= 30`),
    check("users_last_name_length", sql`char_length(${table.lastName}) <= 30`),
    check("users_nickname_length", sql`char_length(${table.nickname}) <= 24`),
  ],
);

// Keep allocated IDs after account deletion so they can never be reused.
export const userPublicIds = pgTable("user_public_ids", {
  publicId: text("public_id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const authRateLimits = pgTable(
  "auth_rate_limits",
  {
    key: text("key").primaryKey(),
    attempts: integer("attempts").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("auth_rate_limits_expiry_idx").on(table.expiresAt)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    publicId: text("public_id")
      .notNull()
      .default(sql`replace(gen_random_uuid()::text, '-', '')`),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    authenticatedAt: timestamp("authenticated_at", { withTimezone: true }).notNull().defaultNow(),
    mfaVerifiedAt: timestamp("mfa_verified_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("sessions_id_unique").on(table.id),
    uniqueIndex("sessions_public_id_unique").on(table.publicId),
    index("sessions_user_idx").on(table.userId),
  ],
);

export const securityEvents = pgTable(
  "security_events",
  {
    id: serial("id").primaryKey(),
    event: text("event").notNull(),
    subject: text("subject").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("security_events_created_idx").on(table.createdAt)],
);

// Anonymous browser events; never store IP addresses, query strings or account details.
export const siteAnalytics = pgTable(
  "site_analytics",
  {
    id: text("id").primaryKey(),
    visitorId: text("visitor_id").notNull(),
    path: text("path").notNull(),
    kind: text("kind").$type<"page_view" | "registration_success">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("site_analytics_created_idx").on(table.createdAt),
    index("site_analytics_path_created_idx").on(table.path, table.createdAt),
    index("site_analytics_visitor_created_idx").on(table.visitorId, table.createdAt),
    check("site_analytics_kind", sql`${table.kind} in ('page_view', 'registration_success')`),
  ],
);

export const emailVerificationCodes = pgTable(
  "email_verification_codes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("verification_user_unique").on(table.userId)],
);

export const passwordResetCodes = pgTable(
  "password_reset_codes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("password_reset_user_unique").on(table.userId)],
);

export const accountDeletionCodes = pgTable("account_deletion_codes", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  sessionId: text("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const newsPosts = pgTable(
  "news_posts",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    status: text("status", { enum: ["draft", "pending_approval", "published", "rejected"] })
      .notNull()
      .default("draft"),
    category: text("category").notNull().default("community"),
    titleUk: text("title_uk").notNull(),
    titleEn: text("title_en").notNull().default(""),
    excerptUk: text("excerpt_uk").notNull(),
    excerptEn: text("excerpt_en").notNull().default(""),
    bodyUk: text("body_uk").notNull().default(""),
    bodyEn: text("body_en").notNull().default(""),
    translationSourceHash: text("translation_source_hash").notNull().default(""),
    translationResultHash: text("translation_result_hash").notNull().default(""),
    imageUrl: text("image_url").notNull().default(""),
    sourceUrl: text("source_url").notNull().default(""),
    sourceName: text("source_name").notNull().default(""),
    interestScore: integer("interest_score").notNull().default(0),
    reactions: integer("reactions").notNull().default(0),
    comments: integer("comments").notNull().default(0),
    publishWebsite: boolean("publish_website").notNull().default(true),
    publishTelegram: boolean("publish_telegram").notNull().default(false),
    publishDiscord: boolean("publish_discord").notNull().default(false),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("news_posts_slug_unique").on(table.slug)],
);

export type StoredRole = "user" | "editor" | "admin";

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: serial("id").primaryKey(),
    actorId: integer("actor_id"),
    actorName: text("actor_name").notNull(),
    actorEmail: text("actor_email").notNull(),
    actorRole: text("actor_role").notNull(),
    action: text("action")
      .$type<"create" | "update" | "delete" | "role_change" | "user_delete">()
      .notNull(),
    targetKind: text("target_kind").notNull(),
    targetId: integer("target_id").notNull(),
    targetName: text("target_name").notNull(),
    details: jsonb("details").$type<Record<string, string>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("admin_audit_logs_created_id_idx").on(table.createdAt, table.id)],
);

export const siteContent = pgTable(
  "site_content",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(),
    data: jsonb("data").$type<Record<string, string | number | boolean>>().notNull(),
    visible: boolean("visible").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("site_content_page_unique")
      .on(table.kind)
      .where(sql`${table.kind} like 'page-%'`),
    uniqueIndex("site_content_partner_slider_unique")
      .on(table.kind)
      .where(sql`${table.kind} = 'partner-slider'`),
  ],
);

// Event and player snapshots preserve the submitted history after content/profile changes.
export type RegistrationPlayer = {
  firstName: string;
  nickname: string;
  lastName: string;
  email: string;
  discord: string;
  telegram: string;
  photoUrl: string;
};

export const playerTeams = pgTable("player_teams", {
  id: serial("id").primaryKey(),
  captainId: integer("captain_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  logoUrl: text("logo_url").notNull().default(""),
  roster: jsonb("roster").$type<RegistrationPlayer[]>().notNull(),
  ...timestamps,
});

export const mediaStorageLock = pgTable("media_storage_lock", { id: integer("id").primaryKey() });
export const mediaAssets = pgTable(
  "media_assets",
  {
    file: text("file").primaryKey(),
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "set null" }),
    bytes: integer("bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("media_assets_owner_idx").on(table.ownerId)],
);
export const mediaDeletionJobs = pgTable("media_deletion_jobs", {
  path: text("path").primaryKey(),
});

export const teamMembers = pgTable(
  "team_members",
  {
    id: serial("id").primaryKey(),
    teamId: integer("team_id")
      .notNull()
      .references(() => playerTeams.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    slot: integer("slot").notNull(),
    status: text("status")
      .$type<"pending" | "accepted" | "declined">()
      .notNull()
      .default("pending"),
    player: jsonb("player").$type<RegistrationPlayer>().notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("team_members_email_unique").on(table.teamId, table.email),
    uniqueIndex("team_members_slot_unique").on(table.teamId, table.slot),
    index("team_members_user_idx").on(table.userId),
    index("team_members_email_idx").on(table.email),
    check("team_members_slot_check", sql`${table.slot} between 0 and 6`),
  ],
);
export const teamInvitationLimits = pgTable("team_invitation_limits", {
  email: text("email").primaryKey(),
  sentAt: jsonb("sent_at").$type<number[]>().notNull(),
});
export const eventCommitments = pgTable(
  "event_commitments",
  {
    id: serial("id").primaryKey(),
    eventKey: integer("event_key").notNull(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Permanent team identity survives cancellation/deletion; accepting is an explicit commitment.
    teamKey: integer("team_key").notNull(),
    teamName: text("team_name").notNull(),
    rulesHash: text("rules_hash").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("event_commitments_user_unique").on(table.eventKey, table.userId)],
);

export const eventTeams = pgTable(
  "event_teams",
  {
    id: serial("id").primaryKey(),
    eventKey: integer("event_key").notNull(),
    eventId: integer("event_id").references(() => siteContent.id, { onDelete: "set null" }),
    captainId: integer("captain_id").references(() => users.id, { onDelete: "set null" }),
    playerTeamId: integer("player_team_id").references(() => playerTeams.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: ["pending", "confirmed", "declined", "cancelled"] })
      .notNull()
      .default("confirmed"),
    logoUrl: text("logo_url").notNull().default(""),
    name: text("name").notNull(),
    rosterSize: integer("roster_size").notNull(),
    eventSnapshot: jsonb("event_snapshot")
      .$type<Record<string, string | number | boolean>>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("event_teams_name_unique")
      .on(table.eventKey, sql`lower(btrim(${table.name}))`)
      .where(sql`${table.status} in ('pending', 'confirmed')`),
    index("event_teams_event_idx").on(table.eventKey),
    check("event_teams_roster_size", sql`${table.rosterSize} between 1 and 10`),
  ],
);

export type EventPlayerSnapshot = {
  firstName: string;
  lastName: string;
  nickname: string;
  email: string;
  discord: string;
  playerRole: string;
  game: string;
  externalId: string;
  gameNickname: string;
  submittedBy: string;
  telegram?: string;
  photoUrl?: string;
  reserve?: boolean;
  noShow?: boolean;
  substitutedAt?: string;
};
export const eventInvitations = pgTable(
  "event_invitations",
  {
    id: serial("id").primaryKey(),
    eventKey: integer("event_key").notNull(),
    teamId: integer("team_id")
      .notNull()
      .references(() => eventTeams.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    slot: integer("slot").notNull(),
    replacement: boolean("replacement").notNull().default(false),
    status: text("status", { enum: ["pending", "accepted", "declined", "cancelled"] })
      .notNull()
      .default("pending"),
    player: jsonb("player").$type<RegistrationPlayer>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("event_invitations_team_email_unique").on(table.teamId, table.email),
    uniqueIndex("event_invitations_team_slot_unique").on(table.teamId, table.slot),
    index("event_invitations_email_idx").on(table.email),
    index("event_invitations_event_idx").on(table.eventKey),
    check("event_invitations_slot", sql`${table.slot} between 0 and 6`),
  ],
);
export const eventRegistrations = pgTable(
  "event_registrations",
  {
    id: serial("id").primaryKey(),
    eventKey: integer("event_key").notNull(),
    eventId: integer("event_id").references(() => siteContent.id, { onDelete: "set null" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    submittedById: integer("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
    teamId: integer("team_id").references(() => eventTeams.id, { onDelete: "restrict" }),
    mode: text("mode").$type<"solo" | "team">().notNull(),
    game: text("game").notNull(),
    externalId: text("external_id"),
    playerSnapshot: jsonb("player_snapshot").$type<EventPlayerSnapshot>().notNull(),
    eventSnapshot: jsonb("event_snapshot")
      .$type<Record<string, string | number | boolean>>()
      .notNull(),
    rulesHash: text("rules_hash").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("event_registrations_user_unique").on(table.eventKey, table.userId),
    uniqueIndex("event_registrations_game_unique").on(table.eventKey, table.game, table.externalId),
    index("event_registrations_team_idx").on(table.teamId),
    index("event_registrations_history_idx").on(table.eventKey, table.acceptedAt),
    index("event_registrations_user_history_idx").on(table.userId, table.acceptedAt),
    check(
      "event_registrations_mode",
      sql`(${table.mode} = 'solo' and ${table.teamId} is null) or (${table.mode} = 'team' and ${table.teamId} is not null)`,
    ),
  ],
);

export const eventIdentityCommitments = pgTable(
  "event_identity_commitments",
  {
    eventKey: integer("event_key").notNull(),
    subject: text("subject").notNull(),
    teamKey: integer("team_key").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("event_identity_commitments_subject_idx").on(table.eventKey, table.subject),
  ],
);
