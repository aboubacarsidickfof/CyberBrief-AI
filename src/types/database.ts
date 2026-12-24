/**
 * Types de la base de données CyberBrief AI.
 *
 * Écrits à la main pour refléter exactement les migrations versionnées de
 * `supabase/migrations/`. Lorsque le projet Supabase hébergé sera créé, ces
 * types pourront être régénérés avec `supabase gen types typescript`.
 */

export type UserRole = "visitor" | "free" | "pro" | "business" | "admin";

export type ArticleStatus = "draft" | "pending_review" | "published" | "rejected" | "archived";

export type CriticalityLevel = "low" | "medium" | "high" | "critical";

export type CveSeverity = "none" | "low" | "medium" | "high" | "critical";

export type AiAnalysisLevel = "quick_summary" | "technical_analysis" | "deep_analysis";

/** Usage de l'IA enregistré dans `ai_analyses` : analyses et traductions. */
export type AiUsageLevel = AiAnalysisLevel | "translation";

export type AiAnalysisStatus = "pending" | "completed" | "failed" | "rejected";

export type TranslationStatus = "draft" | "pending_review" | "published" | "rejected";

export type SourceKind = "rss" | "gmail" | "api" | "vendor" | "official" | "manual";

export type IngestStatus =
  "received" | "processing" | "processed" | "duplicate" | "failed" | "rejected";

export type AutomationStatus = "running" | "success" | "partial" | "failed";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "unpaid"
  | "paused";

export type NotificationType =
  "new_article" | "critical_vulnerability" | "daily_digest" | "weekly_digest" | "system";

export type AlertFrequency = "instant" | "daily" | "weekly";

export type NewsletterStatus = "pending" | "confirmed" | "unsubscribed";

type Timestamps = {
  created_at: string;
  updated_at: string;
};

export type LanguageRow = {
  code: string;
  english_name: string;
  native_name: string;
  is_active: boolean;
  is_default: boolean;
  sort_order: number;
};

export type CategoryRow = Timestamps & {
  id: string;
  slug: string;
  icon: string | null;
  color: string | null;
  sort_order: number;
  is_active: boolean;
};

export type CategoryTranslationRow = {
  category_id: string;
  locale: string;
  name: string;
  description: string | null;
};

export type ProfileRow = Timestamps & {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  locale: string | null;
};

export type UserRoleRow = Timestamps & {
  user_id: string;
  role: UserRole;
  granted_by: string | null;
  from_subscription: boolean;
};

/** Ligne de la fonction `admin_list_users` (réservée aux administrateurs). */
export type AdminUserRow = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  role: UserRole;
  role_updated_at: string;
  created_at: string | null;
  total: number;
};

export type UserPreferencesRow = Timestamps & {
  user_id: string;
  locale: string;
  email_notifications: boolean;
  push_notifications: boolean;
  alert_frequency: AlertFrequency;
  email_since: string | null;
};

export type UserFavoriteCategoryRow = {
  user_id: string;
  category_id: string;
  created_at: string;
};

export type SubscriptionRow = Timestamps & {
  id: string;
  user_id: string;
  plan: "free" | "pro" | "business";
  status: SubscriptionStatus;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  synced_at: string | null;
};

export type SourceRow = Timestamps & {
  id: string;
  name: string;
  slug: string;
  kind: SourceKind;
  url: string | null;
  feed_url: string | null;
  gmail_label: string | null;
  reliability: number | null;
  is_active: boolean;
  last_fetched_at: string | null;
};

export type ArticleRow = Timestamps & {
  id: string;
  slug: string;
  status: ArticleStatus;
  criticality: CriticalityLevel | null;
  source_id: string | null;
  source_url: string;
  source_name: string | null;
  original_locale: string;
  original_title: string;
  original_summary: string | null;
  original_content: string | null;
  image_url: string | null;
  image_credit: string | null;
  title: string;
  summary: string | null;
  technical_analysis: string | null;
  deep_analysis: string | null;
  potential_impacts: string[];
  affected_audiences: string[];
  defensive_recommendations: string[];
  reference_links: unknown[];
  glossary: unknown[];
  confirmed_facts: string[];
  hypotheses: string[];
  is_featured: boolean;
  is_premium: boolean;
  view_count: number;
  published_at: string | null;
  created_by: string | null;
  validated_by: string | null;
  validated_at: string | null;
};

export type ArticleTranslationRow = Timestamps & {
  article_id: string;
  locale: string;
  title: string;
  summary: string | null;
  technical_analysis: string | null;
  deep_analysis: string | null;
  potential_impacts: string[];
  affected_audiences: string[];
  defensive_recommendations: string[];
  glossary: unknown[];
  confirmed_facts: string[];
  hypotheses: string[];
  /** Empreinte du texte français relu (voir `computeSourceFingerprint`). */
  source_fingerprint: string | null;
  status: TranslationStatus;
  translated_by: string | null;
  validated_by: string | null;
  validated_at: string | null;
};

export type ArticleCategoryRow = {
  article_id: string;
  category_id: string;
};

export type IngestItemRow = {
  id: string;
  source_id: string | null;
  external_id: string | null;
  canonical_url: string | null;
  url_hash: string;
  content_hash: string | null;
  title: string | null;
  excerpt: string | null;
  raw_payload: Record<string, unknown> | null;
  status: IngestStatus;
  article_id: string | null;
  error_message: string | null;
  attempts: number;
  received_at: string;
  processed_at: string | null;
};

export type AiAnalysisRow = {
  id: string;
  article_id: string | null;
  ingest_item_id: string | null;
  level: AiUsageLevel;
  status: AiAnalysisStatus;
  content: Record<string, unknown> | null;
  model: string | null;
  prompt_version: string;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_cost_usd: number | null;
  error_message: string | null;
  validated_by: string | null;
  validated_at: string | null;
  created_at: string;
};

export type VulnerabilityRow = Timestamps & {
  id: string;
  cve_id: string;
  title: string | null;
  description: string;
  cvss_score: number | null;
  cvss_vector: string | null;
  severity: CveSeverity | null;
  exploited_in_wild: boolean;
  affected_products: unknown[];
  affected_versions: string[];
  remediation: string | null;
  patches: unknown[];
  official_sources: unknown[];
  published_at: string | null;
  last_modified_at: string | null;
};

export type BookmarkRow = {
  user_id: string;
  article_id: string;
  created_at: string;
};

export type ReadingHistoryRow = {
  user_id: string;
  article_id: string;
  read_at: string;
  progress: number | null;
};

export type AlertRow = Timestamps & {
  id: string;
  user_id: string;
  name: string;
  keywords: string[];
  category_ids: string[];
  min_criticality: CriticalityLevel | null;
  frequency: AlertFrequency;
  is_active: boolean;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  article_id: string | null;
  read_at: string | null;
  created_at: string;
};

/** Ligne renvoyée par la fonction `newsletter_stats` ; `issue_slot` nul : aucun numéro. */
export type NewsletterStatsRow = {
  confirmed: number;
  pending: number;
  issue_slot: string | null;
  article_count: number;
  sent: number;
  rejected: number;
  remaining: number;
};

export type NewsletterSubscriberRow = Timestamps & {
  id: string;
  email: string;
  locale: string;
  user_id: string | null;
  status: NewsletterStatus;
  confirmation_token_hash: string | null;
  confirmation_sent_at: string | null;
  unsubscribe_token: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
};

export type AdminLogRow = {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  ip_hash: string | null;
  created_at: string;
};

export type AutomationLogRow = {
  id: number;
  run_id: string;
  workflow_name: string;
  step: string | null;
  status: AutomationStatus;
  source_id: string | null;
  ingest_item_id: string | null;
  article_id: string | null;
  message: string | null;
  error_details: Record<string, unknown> | null;
  duration_ms: number | null;
  created_at: string;
};

export type ArticleViewRow = {
  id: number;
  article_id: string;
  viewed_at: string;
  visitor_hash: string;
};

type TableDefinition<Row, Relationships extends unknown[] = []> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

export type Database = {
  public: {
    Tables: {
      languages: TableDefinition<LanguageRow>;
      categories: TableDefinition<CategoryRow>;
      category_translations: TableDefinition<CategoryTranslationRow>;
      profiles: TableDefinition<ProfileRow>;
      user_roles: TableDefinition<UserRoleRow>;
      user_preferences: TableDefinition<UserPreferencesRow>;
      user_favorite_categories: TableDefinition<UserFavoriteCategoryRow>;
      subscriptions: TableDefinition<SubscriptionRow>;
      sources: TableDefinition<SourceRow>;
      articles: TableDefinition<ArticleRow>;
      article_translations: TableDefinition<ArticleTranslationRow>;
      article_categories: TableDefinition<ArticleCategoryRow>;
      ingest_items: TableDefinition<IngestItemRow>;
      ai_analyses: TableDefinition<AiAnalysisRow>;
      vulnerabilities: TableDefinition<VulnerabilityRow>;
      bookmarks: TableDefinition<BookmarkRow>;
      reading_history: TableDefinition<ReadingHistoryRow>;
      alerts: TableDefinition<AlertRow>;
      notifications: TableDefinition<NotificationRow>;
      newsletter_subscribers: TableDefinition<NewsletterSubscriberRow>;
      admin_logs: TableDefinition<AdminLogRow>;
      automation_logs: TableDefinition<AutomationLogRow>;
      article_views: TableDefinition<ArticleViewRow>;
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      has_role: { Args: { required_roles: UserRole[] }; Returns: boolean };
      record_article_view: {
        Args: { p_article_id: string; p_visitor_hash: string };
        Returns: undefined;
      };
      apply_subscription: {
        Args: {
          p_user_id: string;
          p_plan: "free" | "pro";
          p_status: SubscriptionStatus;
          p_read_at: string;
          p_subscription_id: string | null;
          p_price_id: string | null;
          p_period_start: string | null;
          p_period_end: string | null;
          p_cancel_at_period_end: boolean;
        };
        Returns: boolean;
      };
      request_newsletter: {
        Args: {
          p_email: string;
          p_locale: string;
          p_token_hash: string;
          p_visitor_hash: string;
        };
        Returns: "send" | "skip" | "limited";
      };
      release_newsletter_request: { Args: { p_token_hash: string }; Returns: undefined };
      confirm_newsletter: { Args: { p_token_hash: string }; Returns: boolean };
      unsubscribe_newsletter: { Args: { p_token: string }; Returns: boolean };
      claim_newsletter: {
        Args: { p_limit?: number; p_daily_limit?: number; p_now?: string };
        Returns: {
          delivery_id: string;
          email: string;
          locale: string;
          unsubscribe_token: string;
          articles: {
            slug: string;
            title: string;
            summary: string | null;
            criticality: CriticalityLevel | null;
          }[];
        }[];
      };
      finish_newsletter_delivery: {
        Args: { p_delivery_id: string; p_outcome: "sent" | "rejected" | "released" };
        Returns: undefined;
      };
      newsletter_stats: { Args: Record<string, never>; Returns: NewsletterStatsRow[] };
      take_rate_limit: {
        Args: { p_keys: string[]; p_limits: number[]; p_seconds: number[]; p_now?: string };
        Returns: number;
      };
      release_rate_limit: { Args: { p_keys: string[] }; Returns: undefined };
      save_push_subscription: {
        Args: {
          p_user_id: string;
          p_session_id: string;
          p_endpoint: string;
          p_p256dh: string;
          p_auth: string;
        };
        Returns: undefined;
      };
      has_push_subscription: {
        Args: { p_user_id: string; p_session_id: string; p_endpoint: string };
        Returns: boolean;
      };
      delete_push_subscription: {
        Args: { p_user_id: string; p_endpoint: string };
        Returns: undefined;
      };
      claim_push_messages: {
        Args: { p_limit?: number; p_now?: string };
        Returns: {
          message_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          locale: string;
          total: number;
          articles: { slug: string; title: string; alert: string | null }[];
        }[];
      };
      finish_push_message: {
        Args: { p_message_id: string; p_outcome: "sent" | "rejected" | "released" | "gone" };
        Returns: undefined;
      };
      claim_alert_emails: {
        Args: { p_limit?: number; p_now?: string };
        Returns: {
          email_id: string;
          email: string;
          locale: string;
          unsubscribe_token: string;
          total: number;
          articles: {
            slug: string;
            title: string;
            criticality: CriticalityLevel | null;
            alert: string | null;
          }[];
        }[];
      };
      finish_alert_email: {
        Args: { p_email_id: string; p_outcome: "sent" | "rejected" | "released" };
        Returns: undefined;
      };
      unsubscribe_alert_emails: { Args: { p_token: string }; Returns: boolean };
      notify_article_alerts: { Args: { p_article_id: string }; Returns: number };
      admin_list_users: {
        Args: {
          p_search?: string;
          p_role?: UserRole;
          p_user_id?: string;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: AdminUserRow[];
      };
    };
    Enums: {
      user_role: UserRole;
      article_status: ArticleStatus;
      criticality_level: CriticalityLevel;
      cve_severity: CveSeverity;
      ai_analysis_level: AiUsageLevel;
      ai_analysis_status: AiAnalysisStatus;
      translation_status: TranslationStatus;
      source_kind: SourceKind;
      ingest_status: IngestStatus;
      automation_status: AutomationStatus;
      subscription_status: SubscriptionStatus;
      notification_type: NotificationType;
      alert_frequency: AlertFrequency;
      newsletter_status: NewsletterStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
