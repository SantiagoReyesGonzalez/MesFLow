-- MesFlow Initial Relational Schema (Cloudflare D1 / SQLite)
-- All monetary amounts are stored as INTEGER in exact Colombian Pesos (COP).

CREATE TABLE IF NOT EXISTS allowed_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'member')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES allowed_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drive_connections (
  user_id TEXT PRIMARY KEY REFERENCES allowed_users(id) ON DELETE CASCADE,
  google_email TEXT NOT NULL,
  encrypted_refresh_token TEXT NOT NULL,
  drive_folder_id TEXT,
  csv_file_id TEXT,
  json_file_id TEXT,
  last_backup_at TEXT,
  last_backup_status TEXT,
  last_backup_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('income', 'base_expense', 'variable_expense', 'savings')),
  icon TEXT NOT NULL DEFAULT 'Wallet',
  color TEXT NOT NULL DEFAULT '#10b981',
  monthly_budget_cop INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS subcategories (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  monthly_budget_cop INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS recurring_templates (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  subcategory_id TEXT REFERENCES subcategories(id),
  title TEXT NOT NULL,
  default_amount_cop INTEGER NOT NULL CHECK(default_amount_cop >= 0),
  due_day INTEGER NOT NULL DEFAULT 1 CHECK(due_day BETWEEN 1 AND 31),
  default_paid_by TEXT NOT NULL DEFAULT 'Hogar',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS savings_pockets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_amount_cop INTEGER NOT NULL DEFAULT 0,
  initial_balance_cop INTEGER NOT NULL DEFAULT 0,
  is_property_equity INTEGER NOT NULL DEFAULT 0 CHECK(is_property_equity IN (0, 1)),
  notes TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  period_ym TEXT NOT NULL,
  tx_date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('income', 'base_expense', 'variable_expense', 'savings')),
  category_id TEXT NOT NULL REFERENCES categories(id),
  subcategory_id TEXT REFERENCES subcategories(id),
  pocket_id TEXT REFERENCES savings_pockets(id),
  pocket_direction INTEGER NOT NULL DEFAULT 1 CHECK(pocket_direction IN (1, -1)),
  amount_cop INTEGER NOT NULL CHECK(amount_cop > 0),
  description TEXT NOT NULL DEFAULT '',
  payment_method TEXT,
  registered_by_user_id TEXT REFERENCES allowed_users(id),
  registered_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS monthly_checklist (
  id TEXT PRIMARY KEY,
  period_ym TEXT NOT NULL,
  template_id TEXT NOT NULL REFERENCES recurring_templates(id) ON DELETE CASCADE,
  expected_amount_cop INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'skipped')),
  transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE(period_ym, template_id)
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_tx_period ON transactions(period_ym, tx_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_cat_period ON transactions(category_id, period_ym);
CREATE INDEX IF NOT EXISTS idx_tx_pocket ON transactions(pocket_id);
CREATE INDEX IF NOT EXISTS idx_checklist_period ON monthly_checklist(period_ym, status);
CREATE INDEX IF NOT EXISTS idx_subcat_cat ON subcategories(category_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
