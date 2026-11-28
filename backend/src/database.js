import pg from 'pg';
import dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(backendDir, '.env') });

const { Pool, types } = pg;
types.setTypeParser(1082, value => value);
const sslCaPath = process.env.PGSSL_CA_CERT
  ? path.resolve(backendDir, process.env.PGSSL_CA_CERT)
  : undefined;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true'
    ? {
      ...(sslCaPath ? { ca: readFileSync(sslCaPath, 'utf8') } : {}),
      rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false'
    }
    : undefined
});

const schemas = {
  users: {
    email: 'TEXT', name: 'TEXT', password: 'TEXT', password_hash: 'TEXT',
    account_type: 'TEXT', role: 'TEXT', business_name: 'TEXT', currency: 'TEXT'
  },
  sessions: { token_hash: 'TEXT', expires_at: 'TIMESTAMPTZ' },
  categories: {
    name: 'TEXT', color: 'TEXT', icon: 'TEXT', is_default: 'BOOLEAN', budget: 'NUMERIC'
  },
  expenses: {
    title: 'TEXT', amount: 'NUMERIC', category: 'TEXT', date: 'DATE',
    payment_method: 'TEXT', account_type: 'TEXT', note: 'TEXT', vendor: 'TEXT',
    gst_rate: 'NUMERIC', invoice_no: 'TEXT', currency: 'TEXT', split_with: 'TEXT'
  },
  incomes: { source: 'TEXT', amount: 'NUMERIC', date: 'DATE', account_type: 'TEXT', note: 'TEXT' },
  recurring: {
    title: 'TEXT', amount: 'NUMERIC', category: 'TEXT', frequency: 'TEXT',
    day_of_month: 'INTEGER', next_due_date: 'DATE', is_active: 'BOOLEAN'
  },
  vendors: {
    vendor_name: 'TEXT', invoice_no: 'TEXT', amount: 'NUMERIC', due_date: 'DATE',
    status: 'TEXT', gst_rate: 'NUMERIC', category: 'TEXT', notes: 'TEXT'
  }
};
const tableNames = Object.keys(schemas);

function assertTable(table) {
  if (!Object.hasOwn(schemas, table)) throw new Error(`Unknown database table: ${table}`);
  return table;
}

function recordFromRow(row, table) {
  if (!row) return null;
  const record = { id: row.id };
  if (row.user_id) record.user_id = row.user_id;
  for (const [field, type] of Object.entries(schemas[table])) {
    const value = row[field];
    if (value === null || value === undefined) continue;
    record[field] = type === 'NUMERIC' || type === 'INTEGER' ? Number(value) : value;
  }
  record.created_at = row.created_at?.toISOString();
  if (row.updated_at) record.updated_at = row.updated_at.toISOString();
  return record;
}

async function createTables() {
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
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
  )`);

  for (const table of tableNames.slice(1)) {
    const fields = Object.entries(schemas[table]).map(([name, type]) => `${name} ${type}`).join(',\n    ');
    const userId = table === 'sessions' ? 'user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,' : 'user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,';
    await pool.query(`CREATE TABLE IF NOT EXISTS ${table} (
      id TEXT PRIMARY KEY,
      ${userId}
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ,
      ${fields}
    )`);
  }
}

async function migrateJsonbPayloads() {
  for (const table of tableNames) {
    const legacy = await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = 'data'`, [table]);
    if (!legacy.rowCount) continue;

    const fields = Object.entries(schemas[table]);
    for (const [field, type] of fields) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${field} ${type}`);
    }
    if (table !== 'users') await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS user_id TEXT`);

    const assignments = fields.map(([field, type]) => {
      const value = type === 'TEXT' ? `data->>'${field}'` : `NULLIF(data->>'${field}', '')::${type}`;
      return `${field} = COALESCE(${field}, ${value})`;
    });
    await pool.query(`UPDATE ${table} SET ${assignments.join(', ')}`);
    await pool.query(`ALTER TABLE ${table} DROP COLUMN data`);
  }
  await pool.query('ALTER TABLE users DROP COLUMN IF EXISTS user_id');
}

export async function initDatabase() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required. Set it in backend/.env to connect to PostgreSQL.');
  }
  await createTables();
  await migrateJsonbPayloads();
  for (const table of tableNames.slice(1)) {
    await pool.query(`CREATE INDEX IF NOT EXISTS ${table}_user_id_idx ON ${table} (user_id)`);
  }
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_idx ON sessions (token_hash)');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users ((lower(email)))');
  for (const table of tableNames) {
    await pool.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    await pool.query(`REVOKE ALL PRIVILEGES ON TABLE ${table} FROM PUBLIC, anon, authenticated`);
  }
}

export const postgresDB = {
  async findUserByEmail(email) {
    const { rows } = await pool.query('SELECT * FROM users WHERE lower(email) = lower($1) LIMIT 1', [email]);
    return recordFromRow(rows[0], 'users');
  },
  async findUserById(id) {
    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return recordFromRow(rows[0], 'users');
  },
  async findSessionByTokenHash(tokenHash) {
    const { rows } = await pool.query('SELECT * FROM sessions WHERE token_hash = $1 LIMIT 1', [tokenHash]);
    return recordFromRow(rows[0], 'sessions');
  },
  async getUserTable(table, userId) {
    const name = assertTable(table);
    if (name === 'users' || !userId) return [];
    const { rows } = await pool.query(`SELECT * FROM ${name} WHERE user_id = $1 ORDER BY created_at DESC`, [userId]);
    return rows.map(row => recordFromRow(row, name));
  },
  async insert(table, item) {
    const name = assertTable(table);
    const fields = Object.keys(schemas[name]).filter(field => item[field] !== undefined);
    const columns = ['id', ...(name === 'users' ? [] : ['user_id']), 'created_at', ...fields];
    const values = [item.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`];
    if (name !== 'users') values.push(item.user_id);
    values.push(item.created_at || new Date().toISOString());
    values.push(...fields.map(field => item[field]));
    const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
    const { rows } = await pool.query(
      `INSERT INTO ${name} (${columns.join(', ')}) VALUES (${placeholders}) RETURNING *`,
      values
    );
    return recordFromRow(rows[0], name);
  },
  async updateForUser(table, id, userId, updates) {
    const name = assertTable(table);
    if (name === 'users' || !userId) return null;
    const fields = Object.keys(updates).filter(field => Object.hasOwn(schemas[name], field));
    const assignments = fields.map((field, index) => `${field} = $${index + 3}`);
    assignments.push('updated_at = NOW()');
    const { rows } = await pool.query(
      `UPDATE ${name} SET ${assignments.join(', ')} WHERE id = $1 AND user_id = $2 RETURNING *`,
      [id, userId, ...fields.map(field => updates[field])]
    );
    return recordFromRow(rows[0], name);
  },
  async delete(table, id) {
    const name = assertTable(table);
    const { rowCount } = await pool.query(`DELETE FROM ${name} WHERE id = $1`, [id]);
    return rowCount > 0;
  },
  async deleteForUser(table, id, userId) {
    const name = assertTable(table);
    if (name === 'users') return false;
    const { rowCount } = await pool.query(`DELETE FROM ${name} WHERE id = $1 AND user_id = $2`, [id, userId]);
    return rowCount > 0;
  },
  close: () => pool.end()
};

export function requestUserId(req) {
  return String(req.authUserId || '');
}

export async function userRows(req, table) {
  const userId = requestUserId(req);
  if (!userId) return [];
  return postgresDB.getUserTable(table, userId);
}
