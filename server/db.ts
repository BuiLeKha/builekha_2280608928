import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface DbUser {
  id: string;
  username: string;
  email: string;
  name: string;
  password_hash: string;
  monthly_budget_total: number;
  totp_secret: string | null;
  totp_pending_secret: string | null;
  totp_enabled: number;
  onboarding_completed: number;
  failed_attempts: number;
  locked_until: number | null;
  created_at: number;
}

export interface DbSession {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  user_agent: string;
  ip: string;
  remember_me: number;
  expires_at: number;
  revoked_at: number | null;
  created_at: number;
  last_used_at: number;
}

export interface DbResetOtp {
  id: string;
  user_id: string;
  otp_hash: string;
  expires_at: number;
  used_at: number | null;
  attempts: number;
  created_at: number;
}

export function getVietnamTodayISO(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath || path.resolve(process.cwd(), 'data', 'so_chi_tieu.sqlite');
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      monthly_budget_total INTEGER NOT NULL DEFAULT 10000000,
      totp_secret TEXT,
      totp_pending_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      refresh_token_hash TEXT NOT NULL UNIQUE,
      user_agent TEXT NOT NULL,
      ip TEXT NOT NULL,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS password_reset_otps (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_reset_otps_user ON password_reset_otps(user_id);

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      color TEXT NOT NULL,
      budget INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, name, type),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user_id);

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      note TEXT,
      receipt_name TEXT,
      receipt_data_url TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, date DESC);

    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      target_amount INTEGER NOT NULL CHECK (target_amount > 0),
      current_amount INTEGER NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
      deadline TEXT NOT NULL,
      note TEXT,
      daily_split_enabled INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_goals_user ON goals(user_id);

    CREATE TABLE IF NOT EXISTS goal_contributions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      goal_id TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      date TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_goal_contrib_lookup ON goal_contributions(user_id, goal_id, date);

    CREATE TABLE IF NOT EXISTS bills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      due_date TEXT NOT NULL,
      category TEXT NOT NULL,
      paid INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_bills_user ON bills(user_id);

    CREATE TABLE IF NOT EXISTS bank_accounts (
      user_id TEXT PRIMARY KEY,
      bank_code TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      account_number TEXT NOT NULL,
      account_holder TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Safe migration: mark ALL existing users (including khabui3108) as already onboarded
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'onboarding_completed')) {
    db.exec('ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0;');
    db.exec('UPDATE users SET onboarding_completed = 1;');
  }

  // Safe migration for existing SQLite databases created before daily_split_enabled existed
  const goalCols = db.prepare('PRAGMA table_info(goals)').all() as Array<{ name: string }>;
  if (!goalCols.some((c) => c.name === 'daily_split_enabled')) {
    db.exec('ALTER TABLE goals ADD COLUMN daily_split_enabled INTEGER NOT NULL DEFAULT 0;');
    db.prepare(
      `UPDATE goals SET daily_split_enabled = 1 WHERE name IN ('Mua laptop mới', 'Quỹ dự phòng 3 tháng')`
    ).run();
  }

  return db;
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function seedDefaultCategories(db: DatabaseSync, userId: string): void {
  const now = Date.now();
  const insertCat = db.prepare(`
    INSERT OR IGNORE INTO categories (id, user_id, name, type, color, budget, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const defaults = [
    { name: 'Ăn uống', type: 'expense', color: '#0f766e', budget: 3500000 },
    { name: 'Đi lại', type: 'expense', color: '#2563eb', budget: 1200000 },
    { name: 'Giải trí', type: 'expense', color: '#d97706', budget: 1000000 },
    { name: 'Hóa đơn', type: 'expense', color: '#dc2626', budget: 2500000 },
    { name: 'Mua sắm', type: 'expense', color: '#7c3aed', budget: 1200000 },
    { name: 'Tiết kiệm', type: 'expense', color: '#007766', budget: 0 },
    { name: 'Khác', type: 'expense', color: '#64748b', budget: 600000 },
    { name: 'Lương', type: 'income', color: '#059669', budget: 0 },
    { name: 'Thưởng', type: 'income', color: '#10b981', budget: 0 },
  ];

  for (const cat of defaults) {
    insertCat.run(newId('cat'), userId, cat.name, cat.type, cat.color, cat.budget, now);
  }
}

export function seedSampleWorkspaceForUser(db: DatabaseSync, userId: string): void {
  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM transactions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM categories WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM goals WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM bills WHERE user_id = ?').run(userId);
    db.prepare('UPDATE users SET monthly_budget_total = ? WHERE id = ?').run(10000000, userId);

    seedDefaultCategories(db, userId);

    const insertTx = db.prepare(`
      INSERT INTO transactions (
        id, user_id, title, amount, type, category, date, note, receipt_name, receipt_data_url, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)
    `);

    // Khớp chính xác: 2 khoản thu (+21.000.000 đ), 6 khoản chi (-2.090.000 đ) -> Số dư 18.910.000 đ (10%)
    const sampleTxs = [
      { title: 'Ăn sáng', amount: 30000, type: 'expense', category: 'Ăn uống', date: '2026-12-16', note: 'Bún bò buổi sáng gần văn phòng', createdAt: now - 1000 },
      { title: 'Cơm trưa văn phòng', amount: 65000, type: 'expense', category: 'Ăn uống', date: '2026-12-14', note: 'Cơm sườn và trà đá', createdAt: now - 2000 },
      { title: 'Đổ xăng xe máy', amount: 85000, type: 'expense', category: 'Đi lại', date: '2026-12-13', note: 'Đầy bình xăng RON 95', createdAt: now - 3000 },
      { title: 'Vé xem phim cuối tuần', amount: 220000, type: 'expense', category: 'Giải trí', date: '2026-12-12', note: '2 vé rạp buổi tối', createdAt: now - 4000 },
      { title: 'Thưởng dự án hoàn thành', amount: 2500000, type: 'income', category: 'Thưởng', date: '2026-12-10', note: 'Hoàn thành mốc bàn giao quý 4', createdAt: now - 5000 },
      { title: 'Mua đồ siêu thị tuần', amount: 740000, type: 'expense', category: 'Ăn uống', date: '2026-12-09', note: 'Rau củ, thịt cá và đồ dùng sinh hoạt', createdAt: now - 6000 },
      { title: 'Tiền internet và điện nước', amount: 950000, type: 'expense', category: 'Hóa đơn', date: '2026-12-06', note: 'Hóa đơn tổng hợp kỳ tháng 11', createdAt: now - 7000 },
      { title: 'Lương tháng 12', amount: 18500000, type: 'income', category: 'Lương', date: '2026-12-05', note: 'Lương chuyển khoản định kỳ', createdAt: now - 8000 },
    ];

    for (const tx of sampleTxs) {
      insertTx.run(
        newId('tx'),
        userId,
        tx.title,
        tx.amount,
        tx.type,
        tx.category,
        tx.date,
        tx.note,
        tx.createdAt
      );
    }

    const insertGoal = db.prepare(`
      INSERT INTO goals (id, user_id, name, target_amount, current_amount, deadline, note, daily_split_enabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertGoal.run(newId('goal'), userId, 'Mua laptop mới', 15000000, 6750000, '2027-04-30', 'Nâng cấp máy phục vụ công việc', 1, now);
    insertGoal.run(newId('goal'), userId, 'Quỹ dự phòng 3 tháng', 30000000, 12000000, '2027-08-15', 'Dự phòng chi phí sinh hoạt khẩn cấp', 1, now);

    const insertBill = db.prepare(`
      INSERT INTO bills (id, user_id, title, amount, due_date, category, paid, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    `);
    insertBill.run(newId('bill'), userId, 'Tiền nhà tháng 12', 4500000, '2026-12-25', 'Hóa đơn', now);
    insertBill.run(newId('bill'), userId, 'Tiền điện sinh hoạt', 620000, '2026-12-22', 'Hóa đơn', now);
    insertBill.run(newId('bill'), userId, 'Gói cước di động', 120000, '2026-12-28', 'Hóa đơn', now);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getGoalWithDailyStats(
  db: DatabaseSync,
  userId: string,
  goalId: string,
  todayIso: string = getVietnamTodayISO()
) {
  const row = db
    .prepare(
      `SELECT g.id,
              g.name,
              g.target_amount AS targetAmount,
              g.current_amount AS currentAmount,
              g.deadline,
              g.note,
              g.daily_split_enabled AS dailySplitEnabled,
              COALESCE((
                SELECT SUM(gc.amount)
                FROM goal_contributions gc
                WHERE gc.goal_id = g.id AND gc.user_id = g.user_id AND gc.date = ?
              ), 0) AS contributedToday,
              (
                SELECT MAX(gc.date)
                FROM goal_contributions gc
                WHERE gc.goal_id = g.id AND gc.user_id = g.user_id
              ) AS lastContributionDate
       FROM goals g
       WHERE g.id = ? AND g.user_id = ?`
    )
    .get(todayIso, goalId, userId) as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    targetAmount: Number(row.targetAmount),
    currentAmount: Number(row.currentAmount),
    deadline: String(row.deadline),
    note: typeof row.note === 'string' ? row.note : undefined,
    dailySplitEnabled: Boolean(row.dailySplitEnabled),
    contributedToday: Number(row.contributedToday || 0),
    lastContributionDate:
      typeof row.lastContributionDate === 'string' ? row.lastContributionDate : undefined,
  };
}

export function getUserBankAccount(db: DatabaseSync, userId: string) {
  const row = db
    .prepare(
      `SELECT bank_code AS bankCode,
              bank_name AS bankName,
              account_number AS accountNumber,
              account_holder AS accountHolder,
              updated_at AS updatedAt
       FROM bank_accounts
       WHERE user_id = ?`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    bankCode: String(row.bankCode),
    bankName: String(row.bankName),
    accountNumber: String(row.accountNumber),
    accountHolder: String(row.accountHolder),
    updatedAt: Number(row.updatedAt),
  };
}

export function getUserWorkspace(
  db: DatabaseSync,
  userId: string,
  todayIso: string = getVietnamTodayISO()
) {
  const user = db
    .prepare(
      'SELECT id, username, email, name, monthly_budget_total, totp_enabled, onboarding_completed, created_at FROM users WHERE id = ?'
    )
    .get(userId) as
    | {
        id: string;
        username: string;
        email: string;
        name: string;
        monthly_budget_total: number;
        totp_enabled: number;
        onboarding_completed: number;
        created_at: number;
      }
    | undefined;

  if (!user) return null;

  const transactions = db
    .prepare(
      `SELECT id, title, amount, type, category, date, note, receipt_name AS receiptName,
              receipt_data_url AS receiptDataUrl, created_at AS createdAt
       FROM transactions
       WHERE user_id = ?
       ORDER BY date DESC, created_at DESC`
    )
    .all(userId);

  const categories = db
    .prepare(
      `SELECT id, name, type, color, budget
       FROM categories
       WHERE user_id = ?
       ORDER BY type DESC, created_at ASC`
    )
    .all(userId);

  const goals = db
    .prepare(
      `SELECT g.id,
              g.name,
              g.target_amount AS targetAmount,
              g.current_amount AS currentAmount,
              g.deadline,
              g.note,
              g.daily_split_enabled AS dailySplitEnabled,
              COALESCE((
                SELECT SUM(gc.amount)
                FROM goal_contributions gc
                WHERE gc.goal_id = g.id AND gc.user_id = g.user_id AND gc.date = ?
              ), 0) AS contributedToday,
              (
                SELECT MAX(gc.date)
                FROM goal_contributions gc
                WHERE gc.goal_id = g.id AND gc.user_id = g.user_id
              ) AS lastContributionDate
       FROM goals g
       WHERE g.user_id = ?
       ORDER BY g.created_at ASC`
    )
    .all(todayIso, userId)
    .map((row) => {
      const r = row as Record<string, unknown>;
      return {
        ...r,
        note: r.note ?? undefined,
        dailySplitEnabled: Boolean(r.dailySplitEnabled),
        contributedToday: Number(r.contributedToday || 0),
        lastContributionDate:
          typeof r.lastContributionDate === 'string' ? r.lastContributionDate : undefined,
      };
    });

  const bills = db
    .prepare(
      `SELECT id, title, amount, due_date AS dueDate, category, paid
       FROM bills
       WHERE user_id = ?
       ORDER BY due_date ASC`
    )
    .all(userId)
    .map((row) => {
      const r = row as Record<string, unknown>;
      return { ...r, paid: Boolean(r.paid) };
    });

  const bankAccount = getUserBankAccount(db, userId);

  return {
    transactions,
    categories,
    goals,
    bills,
    bankAccount,
    profile: {
      name: user.name,
      email: user.email,
      monthlyBudgetTotal: user.monthly_budget_total,
    },
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      monthlyBudgetTotal: user.monthly_budget_total,
      totpEnabled: Boolean(user.totp_enabled),
      onboardingCompleted: Boolean(user.onboarding_completed),
      createdAt: user.created_at,
    },
  };
}
