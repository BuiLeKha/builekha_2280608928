import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDatabase,
  getGoalWithDailyStats,
  getUserBankAccount,
  getUserWorkspace,
  newId,
  seedSampleWorkspaceForUser,
} from './db.ts';
import {
  SlidingRateLimiter,
  generateTotpCode,
  generateTotpSecret,
  hashPassword,
  signAccessToken,
  validatePasswordStrength,
  verifyAccessToken,
  verifyPassword,
  verifyTotpCode,
} from './security.ts';

test('validatePasswordStrength rejects weak passwords and accepts strong ones', () => {
  assert.equal(validatePasswordStrength('123456').valid, false);
  assert.equal(validatePasswordStrength('abcdefgh').valid, false);
  assert.equal(validatePasswordStrength('ABCDEFGH1').valid, false);
  assert.equal(validatePasswordStrength('Abcdefgh').valid, false);
  assert.equal(validatePasswordStrength('MatKhau1!').valid, true);
  assert.equal(validatePasswordStrength('AnToanTaiChinh2026!').score, 4);
});

test('bcrypt password hashing never stores plaintext and verifies accurately', async () => {
  const plain = 'MatKhauBaoMat#2026';
  const hash = await hashPassword(plain);
  assert.notEqual(hash, plain);
  assert.ok(hash.startsWith('$2'));
  assert.equal(await verifyPassword(plain, hash), true);
  assert.equal(await verifyPassword('SaiMatKhau#2026', hash), false);
});

test('access token signs, verifies, and rejects tampering', () => {
  const token = signAccessToken('usr_123', 'ses_abc');
  const payload = verifyAccessToken(token);
  assert.ok(payload);
  assert.equal(payload.sub, 'usr_123');
  assert.equal(payload.sid, 'ses_abc');

  const tampered = `${token.slice(0, -4)}XXXX`;
  assert.equal(verifyAccessToken(tampered), null);
});

test('TOTP RFC 6238 generates and verifies 6-digit codes with tolerance window', () => {
  const secret = generateTotpSecret();
  const now = 1_765_000_000_000;
  const codeNow = generateTotpCode(secret, now);
  assert.match(codeNow, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, codeNow, 1, now), true);
  assert.equal(verifyTotpCode(secret, codeNow, 1, now + 30_000), true);
  assert.equal(verifyTotpCode(secret, codeNow, 0, now + 90_000), false);
  assert.equal(verifyTotpCode(secret, '000000', 0, now), codeNow === '000000');
});

test('SlidingRateLimiter enforces threshold and resets cleanly', () => {
  const limiter = new SlidingRateLimiter();
  assert.equal(limiter.consume('ip:1', 2, 10_000).allowed, true);
  assert.equal(limiter.consume('ip:1', 2, 10_000).allowed, true);
  const blocked = limiter.consume('ip:1', 2, 10_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  limiter.reset('ip:1');
  assert.equal(limiter.consume('ip:1', 2, 10_000).allowed, true);
});

test('SQLite workspace enforces strict user_id data isolation and exact sample reconciliation', () => {
  const db = createDatabase(':memory:');
  const userA = newId('usr');
  const userB = newId('usr');
  const now = Date.now();

  const insertUser = db.prepare(`
    INSERT INTO users (id, username, email, name, password_hash, monthly_budget_total, created_at)
    VALUES (?, ?, ?, ?, 'hash', 10000000, ?)
  `);
  insertUser.run(userA, 'usera', 'a@example.com', 'Người dùng A', now);
  insertUser.run(userB, 'userb', 'b@example.com', 'Người dùng B', now);

  seedSampleWorkspaceForUser(db, userA);

  const wsA = getUserWorkspace(db, userA)!;
  const wsB = getUserWorkspace(db, userB)!;

  assert.equal(wsA.transactions.length, 8);
  assert.equal(wsB.transactions.length, 0);

  const income = (wsA.transactions as Array<{ type: string; amount: number }>)
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amount, 0);
  const expense = (wsA.transactions as Array<{ type: string; amount: number }>)
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + t.amount, 0);
  assert.equal(income, 21000000);
  assert.equal(expense, 2090000);
  assert.equal(income - expense, 18910000);

  // Kiểm tra IDOR: user B không thể xóa giao dịch của user A
  const txAId = (wsA.transactions[0] as { id: string }).id;
  const deleteAttemptByB = db
    .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
    .run(txAId, userB);
  assert.equal(deleteAttemptByB.changes, 0);

  const stillThere = db
    .prepare('SELECT id FROM transactions WHERE id = ? AND user_id = ?')
    .get(txAId, userA);
  assert.ok(stillThere);
});

test('SQLite goal_contributions tracks today sum and resets on next day', () => {
  const db = createDatabase(':memory:');
  const userA = newId('usr');
  const userB = newId('usr');
  const now = Date.now();

  const insertUser = db.prepare(`
    INSERT INTO users (id, username, email, name, password_hash, monthly_budget_total, created_at)
    VALUES (?, ?, ?, ?, 'hash', 10000000, ?)
  `);
  insertUser.run(userA, 'goala', 'goala@example.com', 'User A', now);
  insertUser.run(userB, 'goalb', 'goalb@example.com', 'User B', now);

  seedSampleWorkspaceForUser(db, userA);
  const wsA = getUserWorkspace(db, userA, '2026-12-16')!;
  assert.equal(wsA.goals.length, 2);
  const firstGoal = wsA.goals[0] as unknown as {
    id: string;
    dailySplitEnabled: boolean;
    contributedToday: number;
  };
  assert.equal(firstGoal.dailySplitEnabled, true);
  assert.equal(firstGoal.contributedToday, 0);

  db.prepare(
    'INSERT INTO goal_contributions (id, user_id, goal_id, amount, date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(newId('gc'), userA, firstGoal.id, 62000, '2026-12-16', now);

  const sameDay = getGoalWithDailyStats(db, userA, firstGoal.id, '2026-12-16')!;
  assert.equal(sameDay.contributedToday, 62000);
  assert.equal(sameDay.lastContributionDate, '2026-12-16');

  // Sang ngày mới -> tổng góp hôm nay tự động reset về 0
  const nextDay = getGoalWithDailyStats(db, userA, firstGoal.id, '2026-12-17')!;
  assert.equal(nextDay.contributedToday, 0);
  assert.equal(nextDay.lastContributionDate, '2026-12-16');

  // IDOR check: user B cannot read user A's goal
  assert.equal(getGoalWithDailyStats(db, userB, firstGoal.id, '2026-12-16'), null);

  // Onboarding flag defaults to false for new users
  assert.equal(wsA.user.onboardingCompleted, false);

  // Bank accounts are strictly isolated per user_id
  db.prepare(
    `INSERT INTO bank_accounts (user_id, bank_code, bank_name, account_number, account_holder, updated_at)
     VALUES (?, 'MB', 'MB Bank', '0987654321', 'USER A', ?)`
  ).run(userA, now);
  const bankA = getUserBankAccount(db, userA)!;
  assert.equal(bankA.bankName, 'MB Bank');
  assert.equal(bankA.accountNumber, '0987654321');
  assert.equal(getUserBankAccount(db, userB), null);
});
