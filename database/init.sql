-- ─────────────────────────────────────────────────────────────────────────────
-- Blue Team Defense System — Database Schema  (idempotent, safe to re-run)
-- ─────────────────────────────────────────────────────────────────────────────

-- ── logs ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS logs (
  id          SERIAL       PRIMARY KEY,
  agent_id    VARCHAR(100) NOT NULL,
  source      VARCHAR(50)  NOT NULL,
  raw_log     TEXT         NOT NULL,
  ip_address  VARCHAR(45),
  timestamp   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  -- Enhanced fields for SIEM
  country     VARCHAR(10),
  threat_score NUMERIC(5,2) DEFAULT 0,
  service     VARCHAR(50),
  username    VARCHAR(100),
  auth_result VARCHAR(20),
  auth_method VARCHAR(20),
  hostname    VARCHAR(255),
  message     TEXT,
  status_code INTEGER,
  method      VARCHAR(10),
  url         TEXT,
  user_agent  TEXT
);

-- ── alerts ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alerts (
  id           VARCHAR(40)  PRIMARY KEY,
  agent_id     VARCHAR(100) NOT NULL,
  attack_type  VARCHAR(100) NOT NULL,
  severity     VARCHAR(20)  NOT NULL CHECK (severity IN ('low','medium','high','critical')),
  ip_address   VARCHAR(45),
  description  TEXT         NOT NULL,
  raw_log      TEXT,
  timestamp    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  acknowledged BOOLEAN      NOT NULL DEFAULT FALSE,
  campaign_id  VARCHAR(40),
  risk_score   NUMERIC(5,2) DEFAULT 0,   -- ML risk score 0-100
  -- Enhanced fields for SIEM
  country      VARCHAR(10),
  threat_score NUMERIC(5,2) DEFAULT 0
);

-- ── campaigns ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS campaigns (
  id               VARCHAR(40)  PRIMARY KEY,
  start_time       TIMESTAMPTZ  NOT NULL,
  end_time         TIMESTAMPTZ  NOT NULL,
  total_alerts     INTEGER      NOT NULL DEFAULT 0,
  critical_count   INTEGER      NOT NULL DEFAULT 0,
  high_count       INTEGER      NOT NULL DEFAULT 0,
  medium_count     INTEGER      NOT NULL DEFAULT 0,
  low_count        INTEGER      NOT NULL DEFAULT 0,
  agents           TEXT[]       NOT NULL DEFAULT '{}',
  ips              TEXT[]       NOT NULL DEFAULT '{}',
  attack_types     TEXT[]       NOT NULL DEFAULT '{}',
  top_severity     VARCHAR(20)  NOT NULL DEFAULT 'low',
  status           VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')),
  risk_score       NUMERIC(5,2) DEFAULT 0,   -- ML risk score 0-100
  auto_response    BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── incidents ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS incidents (
  id           SERIAL       PRIMARY KEY,
  campaign_id  VARCHAR(40)  REFERENCES campaigns(id),
  agent_id     TEXT,        -- Agent identifier
  attack_type  VARCHAR(100), -- Attack type
  ip_address   VARCHAR(45),  -- Attacker IP
  response_action VARCHAR(50), -- Response action taken
  status       VARCHAR(20)  NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','resolved','closed')),
  severity     VARCHAR(20)  NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
  assigned_to  VARCHAR(100),
  title        VARCHAR(255) NOT NULL,
  description  TEXT,
  notes        TEXT,
  resolved     BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  resolved_at  TIMESTAMPTZ
);

-- Add missing columns if they don't exist (safe migration)
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='incidents' AND column_name='agent_id') THEN
    ALTER TABLE incidents ADD COLUMN agent_id TEXT;
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='incidents' AND column_name='attack_type') THEN
    ALTER TABLE incidents ADD COLUMN attack_type VARCHAR(100);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='incidents' AND column_name='ip_address') THEN
    ALTER TABLE incidents ADD COLUMN ip_address VARCHAR(45);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='incidents' AND column_name='response_action') THEN
    ALTER TABLE incidents ADD COLUMN response_action VARCHAR(50);
  END IF;
END $$;

-- ── correlation_rules ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS correlation_rules (
  id          SERIAL       PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  conditions  JSONB        NOT NULL, -- Rule conditions in JSON format
  actions     JSONB        NOT NULL, -- Actions to take when rule matches
  enabled     BOOLEAN      NOT NULL DEFAULT TRUE,
  priority    INTEGER      NOT NULL DEFAULT 50,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── alert_correlations ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alert_correlations (
  id          SERIAL       PRIMARY KEY,
  rule_id     INTEGER      REFERENCES correlation_rules(id),
  alert_ids   TEXT[]       NOT NULL, -- Array of correlated alert IDs
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  result      JSONB        -- Rule execution result
);

-- ── external_alerts ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS external_alerts (
  id          SERIAL       PRIMARY KEY,
  alert_id    VARCHAR(40)  REFERENCES alerts(id),
  campaign_id VARCHAR(40)  REFERENCES campaigns(id),
  incident_id INTEGER      REFERENCES incidents(id),
  channel     VARCHAR(50)  NOT NULL, -- email, webhook, slack, etc.
  destination VARCHAR(255) NOT NULL, -- email address, webhook URL, etc.
  status      VARCHAR(20)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','retry')),
  sent_at     TIMESTAMPTZ,
  error_msg   TEXT,
  retry_count INTEGER      NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── anomaly_baselines ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS anomaly_baselines (
  id          SERIAL       PRIMARY KEY,
  metric_name VARCHAR(100) NOT NULL,
  agent_id    VARCHAR(100),
  time_window VARCHAR(20)  NOT NULL, -- hourly, daily, weekly
  baseline_value NUMERIC(10,2) NOT NULL,
  std_deviation NUMERIC(10,2) NOT NULL DEFAULT 0,
  sample_count INTEGER      NOT NULL DEFAULT 0,
  last_updated TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE(metric_name, agent_id, time_window)
);

-- ── agent_activity ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS agent_activity (
  agent_id       VARCHAR(100) PRIMARY KEY,
  hostname       VARCHAR(255),
  ip_address     VARCHAR(45),
  role           VARCHAR(50),
  total_alerts   INTEGER      NOT NULL DEFAULT 0,
  critical_count INTEGER      NOT NULL DEFAULT 0,
  high_count     INTEGER      NOT NULL DEFAULT 0,
  medium_count   INTEGER      NOT NULL DEFAULT 0,
  low_count      INTEGER      NOT NULL DEFAULT 0,
  first_seen     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_seen      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  -- Enhanced fields for SIEM
  status         VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','offline')),
  version        VARCHAR(50),
  os_type        VARCHAR(50),
  risk_score     NUMERIC(5,2) DEFAULT 0
);

-- ── blocked_ips ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS blocked_ips (
  id           SERIAL       PRIMARY KEY,
  ip_address   VARCHAR(45)  NOT NULL UNIQUE,
  reason       TEXT         NOT NULL,
  blocked_by   VARCHAR(20)  NOT NULL DEFAULT 'auto' CHECK (blocked_by IN ('auto','manual')),
  blocked_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ,
  active       BOOLEAN      NOT NULL DEFAULT TRUE,
  -- Enhanced fields for SIEM
  country      VARCHAR(10),
  threat_score NUMERIC(5,2) DEFAULT 0,
  block_count  INTEGER      NOT NULL DEFAULT 1
);

-- ── incident_responses ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS incident_responses (
  id           SERIAL       PRIMARY KEY,
  campaign_id  VARCHAR(40)  NOT NULL,
  trigger_type VARCHAR(50)  NOT NULL,
  action       VARCHAR(50)  NOT NULL,
  details      JSONB,
  executed_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── response_thresholds ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS response_thresholds (
  id        SERIAL      PRIMARY KEY,
  name      VARCHAR(50) NOT NULL UNIQUE,
  condition VARCHAR(50) NOT NULL,
  threshold INTEGER     NOT NULL,
  action    VARCHAR(50) NOT NULL,
  enabled   BOOLEAN     NOT NULL DEFAULT TRUE
);

-- ── user_roles ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_roles (
  id          SERIAL       PRIMARY KEY,
  username    VARCHAR(100) NOT NULL UNIQUE,
  role        VARCHAR(20)  NOT NULL DEFAULT 'analyst' CHECK (role IN ('admin','analyst','viewer')),
  permissions JSONB        NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_login  TIMESTAMPTZ
);

-- ── users (RBAC) ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id           SERIAL       PRIMARY KEY,
  username     VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,   -- HMAC-SHA256 hex
  role         VARCHAR(20)  NOT NULL DEFAULT 'analyst' CHECK (role IN ('admin','analyst')),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_login   TIMESTAMPTZ
);

-- ── Create indexes for performance ───────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_logs_agent_id ON logs(agent_id);
CREATE INDEX IF NOT EXISTS idx_logs_ip_address ON logs(ip_address);
CREATE INDEX IF NOT EXISTS idx_logs_source ON logs(source);
CREATE INDEX IF NOT EXISTS idx_logs_country ON logs(country);
CREATE INDEX IF NOT EXISTS idx_logs_threat_score ON logs(threat_score);

CREATE INDEX IF NOT EXISTS idx_alerts_timestamp ON alerts(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_agent_id ON alerts(agent_id);
CREATE INDEX IF NOT EXISTS idx_alerts_campaign_id ON alerts(campaign_id);
CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts(severity);
CREATE INDEX IF NOT EXISTS idx_alerts_ip_address ON alerts(ip_address);
CREATE INDEX IF NOT EXISTS idx_alerts_attack_type ON alerts(attack_type);
CREATE INDEX IF NOT EXISTS idx_alerts_country ON alerts(country);
CREATE INDEX IF NOT EXISTS idx_alerts_threat_score ON alerts(threat_score);
CREATE INDEX IF NOT EXISTS idx_alerts_acknowledged ON alerts(acknowledged);

CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);
CREATE INDEX IF NOT EXISTS idx_campaigns_start_time ON campaigns(start_time DESC);
CREATE INDEX IF NOT EXISTS idx_campaigns_top_severity ON campaigns(top_severity);
CREATE INDEX IF NOT EXISTS idx_campaigns_updated_at ON campaigns(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaigns_risk_score ON campaigns(risk_score DESC);

CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_campaign_id ON incidents(campaign_id);
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_agent_id ON incidents(agent_id);

CREATE INDEX IF NOT EXISTS idx_blocked_ips_active ON blocked_ips(active);
CREATE INDEX IF NOT EXISTS idx_blocked_ips_ip_address ON blocked_ips(ip_address);
CREATE INDEX IF NOT EXISTS idx_blocked_ips_blocked_at ON blocked_ips(blocked_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_activity_last_seen ON agent_activity(last_seen DESC);
CREATE INDEX IF NOT EXISTS idx_agent_activity_status ON agent_activity(status);

CREATE INDEX IF NOT EXISTS idx_incident_responses_campaign_id ON incident_responses(campaign_id);
CREATE INDEX IF NOT EXISTS idx_incident_responses_executed_at ON incident_responses(executed_at DESC);

-- Full-text search index for logs
CREATE INDEX IF NOT EXISTS idx_logs_fulltext ON logs USING gin(to_tsvector('english', raw_log));

-- ── Insert default response thresholds ───────────────────────────────────────
INSERT INTO response_thresholds (name, condition, threshold, action, enabled)
VALUES 
  ('Critical Alert Threshold', 'critical_count', 3, 'block_ips', TRUE),
  ('High Volume Attack', 'total_alerts', 10, 'create_incident', TRUE),
  ('Sustained Attack', 'high_count', 5, 'emit_alert', TRUE)
ON CONFLICT (name) DO NOTHING;

-- ── Insert default correlation rules ─────────────────────────────────────────
INSERT INTO correlation_rules (name, description, conditions, actions, enabled, priority)
VALUES 
  (
    'Multi-Stage Attack',
    'SSH brute force followed by privilege escalation within 10 minutes',
    '{"attack_types": ["ssh_brute_force", "privilege_escalation"], "time_window": 600, "same_ip": true}',
    '{"create_incident": true, "severity": "critical", "block_ip": true}',
    TRUE,
    90
  ),
  (
    'Coordinated Web Attack',
    'Multiple web attacks from different IPs targeting same agent',
    '{"attack_types": ["sqli", "xss", "path_traversal"], "time_window": 300, "same_agent": true, "min_ips": 3}',
    '{"create_incident": true, "severity": "high", "alert_soc": true}',
    TRUE,
    80
  ),
  (
    'Reconnaissance Pattern',
    'Port scanning followed by web attacks',
    '{"attack_types": ["port_scanning", "web_attack"], "time_window": 1800, "same_ip": true}',
    '{"escalate_severity": "high", "create_incident": false}',
    TRUE,
    70
  )
ON CONFLICT (name) DO NOTHING;

-- ── Insert default admin user ────────────────────────────────────────────────
INSERT INTO user_roles (username, role, permissions)
VALUES 
  ('admin', 'admin', '{"read": true, "write": true, "delete": true, "manage_users": true}'),
  ('analyst', 'analyst', '{"read": true, "write": false, "delete": false, "manage_users": false}')
ON CONFLICT (username) DO NOTHING;