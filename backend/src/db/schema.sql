-- Skenetic Digital SEO Intelligence - Normalized MySQL / TiDB Cloud Schema

CREATE TABLE IF NOT EXISTS roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role_id INT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  refresh_token_hash VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
  INDEX idx_users_email (email),
  INDEX idx_users_role (role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash VARCHAR(255) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_prt_token (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS websites (
  id INT AUTO_INCREMENT PRIMARY KEY,
  created_by INT NOT NULL,
  name VARCHAR(160) NOT NULL,
  url VARCHAR(500) NOT NULL,
  normalized_domain VARCHAR(255) NOT NULL,
  business_name VARCHAR(180) NOT NULL,
  business_category VARCHAR(140) NOT NULL,
  target_country VARCHAR(100) NOT NULL,
  target_city VARCHAR(120) NOT NULL,
  business_address TEXT NULL,
  primary_services TEXT NULL,
  target_audience TEXT NULL,
  contact_info TEXT NULL,
  target_keywords TEXT NULL,
  status ENUM('active', 'under_audit', 'paused', 'archived') NOT NULL DEFAULT 'under_audit',
  health_score INT NULL,
  last_audited_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_websites_user FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_websites_domain (normalized_domain),
  INDEX idx_websites_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS website_technology (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  detected_platform VARCHAR(100) NOT NULL,
  platform_confidence ENUM('high', 'medium', 'low', 'unknown') NOT NULL DEFAULT 'unknown',
  frontend_tech VARCHAR(160) NOT NULL DEFAULT 'Unknown',
  frontend_status ENUM('Detected', 'Likely', 'Unknown', 'Not publicly detectable') NOT NULL DEFAULT 'Unknown',
  backend_tech VARCHAR(160) NOT NULL DEFAULT 'Not publicly detectable',
  backend_status ENUM('Detected', 'Likely', 'Unknown', 'Not publicly detectable') NOT NULL DEFAULT 'Not publicly detectable',
  database_tech VARCHAR(160) NOT NULL DEFAULT 'Not publicly detectable',
  database_status ENUM('Detected', 'Likely', 'Unknown', 'Not publicly detectable') NOT NULL DEFAULT 'Not publicly detectable',
  server_info VARCHAR(255) NULL,
  detected_plugins JSON NULL,
  evidence_json JSON NOT NULL,
  detected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tech_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_tech_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS website_pages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  url VARCHAR(700) NOT NULL,
  page_type ENUM('homepage', 'service', 'about', 'contact', 'blog', 'other') NOT NULL DEFAULT 'other',
  http_status INT NULL,
  title VARCHAR(500) NULL,
  recommended_title VARCHAR(500) NULL,
  meta_description TEXT NULL,
  recommended_meta_description TEXT NULL,
  h1_text VARCHAR(500) NULL,
  headings_json JSON NULL,
  word_count INT DEFAULT 0,
  images_total INT DEFAULT 0,
  images_missing_alt INT DEFAULT 0,
  internal_links_count INT DEFAULT 0,
  external_links_count INT DEFAULT 0,
  canonical_url VARCHAR(700) NULL,
  has_og_tags TINYINT(1) DEFAULT 0,
  has_schema TINYINT(1) DEFAULT 0,
  schema_types_json JSON NULL,
  primary_keyword VARCHAR(180) NULL,
  secondary_keywords_json JSON NULL,
  ai_onpage_json JSON NULL,
  load_time_ms INT NULL,
  is_indexable TINYINT(1) DEFAULT 1,
  last_crawled_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pages_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_pages_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS seo_audits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  triggered_by INT NULL,
  status ENUM('running', 'completed', 'failed') NOT NULL DEFAULT 'running',
  pages_crawled INT NOT NULL DEFAULT 0,
  health_score INT NULL,
  critical_count INT NOT NULL DEFAULT 0,
  high_count INT NOT NULL DEFAULT 0,
  medium_count INT NOT NULL DEFAULT 0,
  low_count INT NOT NULL DEFAULT 0,
  has_https TINYINT(1) DEFAULT 0,
  has_robots_txt TINYINT(1) DEFAULT 0,
  has_xml_sitemap TINYINT(1) DEFAULT 0,
  core_web_vitals_json JSON NULL,
  summary_json JSON NULL,
  error_message TEXT NULL,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME NULL,
  CONSTRAINT fk_audits_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  CONSTRAINT fk_audits_user FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_audits_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS seo_issues (
  id INT AUTO_INCREMENT PRIMARY KEY,
  audit_id INT NOT NULL,
  website_id INT NOT NULL,
  page_url VARCHAR(700) NOT NULL,
  category ENUM('on_page', 'technical', 'local', 'content') NOT NULL DEFAULT 'on_page',
  issue_name VARCHAR(255) NOT NULL,
  severity ENUM('Critical', 'High', 'Medium', 'Low') NOT NULL DEFAULT 'Medium',
  why_it_matters TEXT NOT NULL,
  recommended_solution TEXT NOT NULL,
  implementation_instructions TEXT NOT NULL,
  status ENUM('Pending', 'In Progress', 'Completed') NOT NULL DEFAULT 'Pending',
  verification_status ENUM('Unverified', 'Verified', 'Failed') NOT NULL DEFAULT 'Unverified',
  verified_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_issues_audit FOREIGN KEY (audit_id) REFERENCES seo_audits(id) ON DELETE CASCADE,
  CONSTRAINT fk_issues_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_issues_website (website_id),
  INDEX idx_issues_severity (severity),
  INDEX idx_issues_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS keywords (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  keyword VARCHAR(255) NOT NULL,
  keyword_type ENUM('primary', 'secondary', 'local', 'competitor_gap', 'gsc_query') NOT NULL DEFAULT 'primary',
  target_url VARCHAR(700) NULL,
  search_intent VARCHAR(80) NULL,
  data_source ENUM('gsc_actual', 'ai_suggested', 'manual', 'third_party_estimated') NOT NULL DEFAULT 'manual',
  current_position DECIMAL(6,2) NULL,
  previous_position DECIMAL(6,2) NULL,
  clicks INT DEFAULT 0,
  impressions INT DEFAULT 0,
  ctr DECIMAL(6,4) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_keywords_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_keywords_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS keyword_rank_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  keyword_id INT NOT NULL,
  website_id INT NOT NULL,
  recorded_date DATE NOT NULL,
  position DECIMAL(6,2) NULL,
  clicks INT DEFAULT 0,
  impressions INT DEFAULT 0,
  ctr DECIMAL(6,4) DEFAULT 0,
  data_source ENUM('gsc_actual', 'third_party_estimated', 'manual') NOT NULL DEFAULT 'gsc_actual',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_krh_keyword FOREIGN KEY (keyword_id) REFERENCES keywords(id) ON DELETE CASCADE,
  CONSTRAINT fk_krh_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_krh_website_date (website_id, recorded_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS seo_tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  assigned_to INT NULL,
  phase ENUM('day1', 'month1', 'month2', 'month3', 'months_4_6', 'months_7_12', 'monthly_strategy', 'custom') NOT NULL DEFAULT 'day1',
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  priority ENUM('Critical', 'High', 'Medium', 'Low') NOT NULL DEFAULT 'Medium',
  estimated_time VARCHAR(60) NULL,
  implementation_guide TEXT NOT NULL,
  platform_instructions TEXT NOT NULL,
  verification_method TEXT NULL,
  status ENUM('Pending', 'In Progress', 'Completed') NOT NULL DEFAULT 'Pending',
  due_date DATE NULL,
  completed_at DATETIME NULL,
  verified_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tasks_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  CONSTRAINT fk_tasks_user FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_tasks_website (website_id),
  INDEX idx_tasks_phase (phase),
  INDEX idx_tasks_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS seo_roadmaps (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  duration_months INT NOT NULL DEFAULT 12,
  roadmap_json JSON NOT NULL,
  generated_by VARCHAR(60) NOT NULL DEFAULT 'ai_specialist',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_roadmaps_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_roadmaps_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS seo_recommendations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  category ENUM('platform_guide', 'on_page', 'local_seo', 'technical', 'content', 'ai_specialist') NOT NULL,
  title VARCHAR(255) NOT NULL,
  problem TEXT NOT NULL,
  location_target VARCHAR(500) NULL,
  why_fix TEXT NOT NULL,
  what_to_change TEXT NOT NULL,
  how_to_change TEXT NOT NULL,
  platform_method TEXT NOT NULL,
  verification_steps TEXT NOT NULL,
  next_steps TEXT NOT NULL,
  status ENUM('Pending', 'In Progress', 'Completed') NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_recs_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_recs_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS competitors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  name VARCHAR(160) NOT NULL,
  url VARCHAR(500) NOT NULL,
  analysis_json JSON NULL,
  keyword_gaps_json JSON NULL,
  last_analyzed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_comp_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_comp_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS search_console_connections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL UNIQUE,
  connected_by INT NOT NULL,
  google_email VARCHAR(190) NULL,
  property_url VARCHAR(500) NULL,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NULL,
  token_expires_at DATETIME NULL,
  last_synced_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_gsc_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  CONSTRAINT fk_gsc_user FOREIGN KEY (connected_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS search_console_metrics (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  metric_date DATE NOT NULL,
  clicks INT NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  ctr DECIMAL(6,4) NOT NULL DEFAULT 0,
  avg_position DECIMAL(6,2) NOT NULL DEFAULT 0,
  top_queries_json JSON NULL,
  top_pages_json JSON NULL,
  countries_json JSON NULL,
  devices_json JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_gscm_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  UNIQUE KEY uq_gscm_website_date (website_id, metric_date),
  INDEX idx_gscm_date (metric_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_connections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL UNIQUE,
  connected_by INT NOT NULL,
  google_email VARCHAR(190) NULL,
  ga4_property_id VARCHAR(120) NULL,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NULL,
  token_expires_at DATETIME NULL,
  last_synced_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ga4_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  CONSTRAINT fk_ga4_user FOREIGN KEY (connected_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_metrics (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  metric_date DATE NOT NULL,
  organic_sessions INT NOT NULL DEFAULT 0,
  organic_users INT NOT NULL DEFAULT 0,
  paid_sessions INT NOT NULL DEFAULT 0,
  direct_sessions INT NOT NULL DEFAULT 0,
  referral_sessions INT NOT NULL DEFAULT 0,
  engagement_rate DECIMAL(6,4) NOT NULL DEFAULT 0,
  key_events INT NOT NULL DEFAULT 0,
  form_submissions INT NOT NULL DEFAULT 0,
  landing_pages_json JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ga4m_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  UNIQUE KEY uq_ga4m_website_date (website_id, metric_date),
  INDEX idx_ga4m_date (metric_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS leads (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  lead_name VARCHAR(160) NOT NULL,
  contact_info VARCHAR(255) NOT NULL,
  source ENUM('Organic Google Search', 'Google Business Profile', 'Direct', 'Referral', 'Paid Advertising', 'Other') NOT NULL DEFAULT 'Organic Google Search',
  landing_page VARCHAR(500) NULL,
  lead_date DATE NOT NULL,
  lead_status ENUM('New', 'Contacted', 'Qualified', 'Converted', 'Lost') NOT NULL DEFAULT 'New',
  keyword VARCHAR(255) NULL,
  attribution_method VARCHAR(120) NULL,
  notes TEXT NULL,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_leads_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  CONSTRAINT fk_leads_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_leads_website (website_id),
  INDEX idx_leads_source (source),
  INDEX idx_leads_date (lead_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS monthly_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  report_month VARCHAR(7) NOT NULL,
  report_json JSON NOT NULL,
  next_month_strategy_json JSON NULL,
  generated_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mr_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  CONSTRAINT fk_mr_user FOREIGN KEY (generated_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_mr_website_month (website_id, report_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_analysis_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  website_id INT NOT NULL,
  user_id INT NULL,
  analysis_type VARCHAR(80) NOT NULL,
  prompt_summary TEXT NULL,
  response_json JSON NOT NULL,
  model_used VARCHAR(80) NOT NULL,
  tokens_used INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ai_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  CONSTRAINT fk_ai_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_ai_website (website_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  website_id INT NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(80) NULL,
  entity_id INT NULL,
  details_json JSON NULL,
  ip_address VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_logs_website FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  INDEX idx_logs_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_by INT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
