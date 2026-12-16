import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { calculateSummary } from './ledger.ts';
import {
  generateTotpCode,
  hmacSha1,
  sha256Hex,
  verifyTotpCode,
} from './localCrypto.ts';
import {
  LocalExpenseStore,
  LocalStoreError,
  type StorageLike,
} from './localStore.ts';
import type {
  AppState,
  AuthUser,
  BankAccount,
  SavingsGoal,
  Transaction,
} from '../types/expense.ts';

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

test('pure-JS sha256Hex and hmacSha1 match Node crypto exactly', () => {
  const samples = ['', 'hello world', 'SoChiTieu-2026-Tiếng Việt!'];
  for (const s of samples) {
    const expected = crypto.createHash('sha256').update(s, 'utf8').digest('hex');
    assert.equal(sha256Hex(s), expected);
  }

  const key = Buffer.from('12345678901234567890', 'utf8');
  const msg = Buffer.from('test message for hmac-sha1', 'utf8');
  const expectedHmac = crypto.createHmac('sha1', key).update(msg).digest('hex');
  const actualHmac = Buffer.from(hmacSha1(key, msg)).toString('hex');
  assert.equal(actualHmac, expectedHmac);
});

test('localStorage store hashes passwords, enforces lockout, and isolates user workspaces', async () => {
  const storage = createMemoryStorage();
  const store = new LocalExpenseStore(storage);

  // Register user A
  const regA = await store.handleRequest<{ user: AuthUser }>('/api/auth/register', 'POST', {
    name: 'Nguyễn Văn A',
    username: 'usera',
    email: 'a@example.com',
    password: 'StrongPass#2026',
    confirmPassword: 'StrongPass#2026',
  });
  assert.equal(regA.user.onboardingCompleted, false);

  // Verify raw localStorage never stores plaintext password
  const rawUsers = storage.getItem('sochitieu_v1_users') || '';
  assert.ok(!rawUsers.includes('StrongPass#2026'));
  assert.ok(rawUsers.includes('$2'));

  // Duplicate email rejected
  await assert.rejects(
    () =>
      store.handleRequest('/api/auth/register', 'POST', {
        name: 'Dup',
        username: 'other',
        email: 'a@example.com',
        password: 'StrongPass#2026',
        confirmPassword: 'StrongPass#2026',
      }),
    (err: unknown) => err instanceof LocalStoreError && err.status === 409
  );

  // Onboarding A
  const onboardA = await store.handleRequest<AppState & { user: AuthUser }>(
    '/api/onboarding/complete',
    'POST',
    {
      monthlyIncome: 15_000_000,
      incomeTitle: 'Lương A',
      monthlyBudgetTotal: 9_000_000,
      date: '2026-12-16',
      goals: [
        {
          name: 'Mua laptop',
          targetAmount: 15_000_000,
          deadline: '2027-06-30',
          dailySplitEnabled: true,
        },
      ],
    }
  );
  assert.equal(onboardA.user.onboardingCompleted, true);
  assert.equal(onboardA.transactions.length, 1);
  assert.equal(onboardA.goals.length, 1);
  const goalAId = onboardA.goals[0].id;
  const txAId = onboardA.transactions[0].id;

  // Save bank account A
  const bankA = await store.handleRequest<{ bankAccount: BankAccount }>(
    '/api/bank-account',
    'PUT',
    {
      bankCode: 'MB',
      bankName: 'MB Bank',
      accountNumber: '0987654321',
      accountHolder: 'Nguyễn Văn A',
    }
  );
  assert.equal(bankA.bankAccount.accountHolder, 'NGUYEN VAN A');

  // Register user B (automatically switches active session to B)
  await store.handleRequest('/api/auth/register', 'POST', {
    name: 'Trần Thị B',
    username: 'userb',
    email: 'b@example.com',
    password: 'StrongPass#2026',
    confirmPassword: 'StrongPass#2026',
  });
  const wsB = await store.handleRequest<AppState & { user: AuthUser }>('/api/workspace', 'GET');
  assert.equal(wsB.transactions.length, 0);
  assert.equal(wsB.goals.length, 0);
  assert.equal(wsB.bankAccount, null);

  // User B cannot access or delete User A's tx/goal
  await assert.rejects(
    () => store.handleRequest(`/api/transactions/${txAId}`, 'DELETE'),
    (err: unknown) => err instanceof LocalStoreError && err.status === 404
  );
  await assert.rejects(
    () => store.handleRequest(`/api/goals/${goalAId}`, 'DELETE'),
    (err: unknown) => err instanceof LocalStoreError && err.status === 404
  );

  // Lockout after 5 failed attempts on user A
  await store.handleRequest('/api/auth/logout', 'POST');
  for (let i = 0; i < 4; i += 1) {
    await assert.rejects(
      () =>
        store.handleRequest('/api/auth/login', 'POST', {
          identifier: 'usera',
          password: 'WrongPassword#1',
        }),
      (err: unknown) => err instanceof LocalStoreError && err.status === 401
    );
  }
  await assert.rejects(
    () =>
      store.handleRequest('/api/auth/login', 'POST', {
        identifier: 'usera',
        password: 'WrongPassword#1',
      }),
    (err: unknown) => err instanceof LocalStoreError && err.status === 423
  );
});

test('localStorage goals support daily contribute reset, withdrawal validation, and bank saving', async () => {
  const storage = createMemoryStorage();
  const store = new LocalExpenseStore(storage);

  await store.handleRequest('/api/auth/register', 'POST', {
    name: 'Test Saver',
    username: 'saver',
    email: 'saver@example.com',
    password: 'StrongPass#2026',
    confirmPassword: 'StrongPass#2026',
  });

  const { goal } = await store.handleRequest<{ goal: SavingsGoal }>('/api/goals', 'POST', {
    name: 'Quỹ laptop',
    targetAmount: 10_000_000,
    currentAmount: 500_000,
    deadline: '2027-06-30',
    dailySplitEnabled: true,
  });

  // Contribute today
  const contrib = await store.handleRequest<{
    goal: SavingsGoal;
    transaction: Transaction;
  }>(`/api/goals/${goal.id}/contribute`, 'POST', {
    amount: 100_000,
    date: '2026-12-16',
    isDailyQuick: true,
  });
  assert.equal(contrib.goal.currentAmount, 600_000);
  assert.equal(contrib.goal.contributedToday, 100_000);
  assert.equal(contrib.transaction.type, 'expense');
  assert.equal(contrib.transaction.category, 'Tiết kiệm');

  // Over-balance withdraw rejected
  await assert.rejects(
    () =>
      store.handleRequest(`/api/goals/${goal.id}/withdraw`, 'POST', {
        amount: 700_000,
        bankAccount: {
          bankCode: 'VCB',
          bankName: 'Vietcombank',
          accountNumber: '1234567890',
          accountHolder: 'Lê Minh Tuấn',
        },
        saveBankAccount: true,
      }),
    (err: unknown) => err instanceof LocalStoreError && err.status === 400
  );

  // Valid withdraw saves bank account & records income tx
  const wd = await store.handleRequest<{
    goal: SavingsGoal;
    bankAccount: BankAccount;
    transaction: Transaction;
    message: string;
  }>(`/api/goals/${goal.id}/withdraw`, 'POST', {
    amount: 200_000,
    reason: 'Mua chuột',
    date: '2026-12-16',
    bankAccount: {
      bankCode: 'VCB',
      bankName: 'Vietcombank',
      accountNumber: '1234567890',
      accountHolder: 'Lê Minh Tuấn',
    },
    saveBankAccount: true,
  });
  assert.equal(wd.goal.currentAmount, 400_000);
  assert.equal(wd.bankAccount.bankName, 'Vietcombank');
  assert.equal(wd.bankAccount.accountHolder, 'LE MINH TUAN');
  assert.equal(wd.transaction.type, 'income');
  assert.equal(wd.transaction.category, 'Tiết kiệm');
  assert.equal(wd.transaction.title, 'Rút quỹ: Quỹ laptop');
  assert.ok(wd.transaction.note?.includes('Mua chuột'));
  assert.ok(wd.message.includes('200.000 đ'));
});

test('localStorage supports forgot-password OTP reset, 2FA TOTP flow, and exact sample reset', async () => {
  const storage = createMemoryStorage();
  const fixedNow = Date.now();
  const store = new LocalExpenseStore(storage, () => fixedNow);

  await store.handleRequest('/api/auth/register', 'POST', {
    name: 'TFA User',
    username: 'tfauser',
    email: 'tfa@example.com',
    password: 'StrongPass#2026',
    confirmPassword: 'StrongPass#2026',
  });

  // Reset sample data reconciles to 18.910.000 đ
  const sample = await store.handleRequest<AppState & { user: AuthUser }>(
    '/api/workspace/reset-sample',
    'POST'
  );
  const summary = calculateSummary(sample.transactions);
  assert.equal(sample.transactions.length, 8);
  assert.equal(summary.totalIncome, 21_000_000);
  assert.equal(summary.totalExpense, 2_090_000);
  assert.equal(summary.balance, 18_910_000);
  assert.equal(summary.expenseRatio, 10);

  // Setup & enable 2FA
  const setup = await store.handleRequest<{ secret: string; qrDataUrl: string }>(
    '/api/auth/2fa/setup',
    'POST'
  );
  assert.ok(setup.qrDataUrl.startsWith('data:image/png;base64,'));
  const code = generateTotpCode(setup.secret, fixedNow);
  assert.equal(verifyTotpCode(setup.secret, code, 1, fixedNow), true);

  const enabled = await store.handleRequest<{ user: AuthUser }>('/api/auth/2fa/enable', 'POST', {
    code,
  });
  assert.equal(enabled.user.totpEnabled, true);

  // Logout & login requires 2FA challenge
  await store.handleRequest('/api/auth/logout', 'POST');
  const loginRes = await store.handleRequest<{
    requires2FA: boolean;
    challengeToken: string;
  }>('/api/auth/login', 'POST', {
    identifier: 'tfauser',
    password: 'StrongPass#2026',
  });
  assert.equal(loginRes.requires2FA, true);
  assert.ok(loginRes.challengeToken);

  const verified = await store.handleRequest<{ user: AuthUser }>('/api/auth/verify-2fa', 'POST', {
    challengeToken: loginRes.challengeToken,
    code,
  });
  assert.equal(verified.user.username, 'tfauser');

  // Forgot & reset password
  const forgot = await store.handleRequest<{ previewOtp?: string }>(
    '/api/auth/forgot-password',
    'POST',
    { identifier: 'tfa@example.com' }
  );
  assert.ok(forgot.previewOtp && /^\d{6}$/.test(forgot.previewOtp));

  await store.handleRequest('/api/auth/reset-password', 'POST', {
    identifier: 'tfa@example.com',
    otp: forgot.previewOtp,
    newPassword: 'NewStrongPass#2027',
    confirmPassword: 'NewStrongPass#2027',
  });

  // Active session was revoked by reset
  await assert.rejects(
    () => store.handleRequest('/api/auth/me', 'GET'),
    (err: unknown) => err instanceof LocalStoreError && err.status === 401
  );

  // Login with new password works (still triggers 2FA)
  const relogin = await store.handleRequest<{ requires2FA: boolean }>('/api/auth/login', 'POST', {
    identifier: 'tfa@example.com',
    password: 'NewStrongPass#2027',
  });
  assert.equal(relogin.requires2FA, true);
});
