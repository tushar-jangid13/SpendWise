CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  password TEXT,
  password_hash TEXT,
  account_type TEXT NOT NULL DEFAULT 'individual',
  role TEXT NOT NULL DEFAULT 'owner',
  business_name TEXT,
  currency TEXT NOT NULL DEFAULT 'INR'
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  name TEXT NOT NULL,
  color TEXT,
  icon TEXT,
  is_default BOOLEAN,
  budget NUMERIC
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  title TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  category TEXT,
  date DATE,
  payment_method TEXT,
  account_type TEXT,
  note TEXT,
  vendor TEXT,
  gst_rate NUMERIC,
  invoice_no TEXT,
  currency TEXT,
  split_with TEXT
);

CREATE TABLE IF NOT EXISTS incomes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  source TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  date DATE,
  account_type TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS recurring (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  title TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  category TEXT,
  frequency TEXT,
  day_of_month INTEGER,
  next_due_date DATE,
  is_active BOOLEAN
);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  vendor_name TEXT NOT NULL,
  invoice_no TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  due_date DATE,
  status TEXT,
  gst_rate NUMERIC,
  category TEXT,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS categories_user_id_idx ON categories (user_id);
CREATE INDEX IF NOT EXISTS expenses_user_id_idx ON expenses (user_id);
CREATE INDEX IF NOT EXISTS incomes_user_id_idx ON incomes (user_id);
CREATE INDEX IF NOT EXISTS recurring_user_id_idx ON recurring (user_id);
CREATE INDEX IF NOT EXISTS vendors_user_id_idx ON vendors (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_idx ON sessions (token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users (lower(email));
