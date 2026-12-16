import type {
  AppState,
  AuthUser,
  BankAccount,
  BillReminder,
  CategoryItem,
  SavingsGoal,
  SessionInfo,
  Transaction,
} from '../types/expense';
import {
  DEFAULT_BILLS,
  DEFAULT_CATEGORIES,
  DEFAULT_GOALS,
  DEFAULT_TRANSACTIONS,
  evaluatePasswordStrength,
  formatVND,
  getTodayISO,
  normalizeAccountHolderName,
  validateBankAccountInput,
} from './ledger';
import {
  buildTotpSetupPayload,
  generateId,
  generateNumericOtp,
  generateOpaqueToken,
  generateTotpSecret,
  hashPassword,
  sha256Hex,
  verifyPassword,
  verifyTotpCode,
} from './localCrypto';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class LocalStoreError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'LocalStoreError';
    this.status = status;
  }
}

interface StoredUser {
  id: string;
  username: string;
  email: string;
  name: string;
  passwordHash: string;
  monthlyBudgetTotal: number;
  totpSecret: string | null;
  totpPendingSecret: string | null;
  totpEnabled: boolean;
  onboardingCompleted: boolean;
  failedAttempts: number;
  lockedUntil: number | null;
  createdAt: number;
}

interface StoredSession {
  id: string;
  userId: string;
  userAgent: string;
  ip: string;
  rememberMe: boolean;
  expiresAt: number;
  revokedAt: number | null;
  createdAt: number;
  lastUsedAt: number;
}

interface StoredResetOtp {
  id: string;
  userId: string;
  otpHash: string;
  expiresAt: number;
  usedAt: number | null;
  attempts: number;
  createdAt: number;
}

interface StoredChallenge {
  token: string;
  userId: string;
  rememberMe: boolean;
  expiresAt: number;
}

interface StoredGoalContribution {
  id: string;
  goalId: string;
  amount: number;
  date: string; // YYYY-MM-DD
  createdAt: number;
}

interface StoredWorkspace {
  transactions: Transaction[];
  categories: CategoryItem[];
  goals: SavingsGoal[];
  goalContributions: StoredGoalContribution[];
  bills: BillReminder[];
  bankAccount: BankAccount | null;
}

const KEYS = {
  users: 'sochitieu_v1_users',
  sessions: 'sochitieu_v1_sessions',
  activeSession: 'sochitieu_v1_active_session',
  resetOtps: 'sochitieu_v1_reset_otps',
  challenges: 'sochitieu_v1_challenges',
  workspaces: 'sochitieu_v1_workspaces',
} as const;

const SESSION_TTL_DEFAULT_MS = 24 * 60 * 60 * 1000; // 1 ngày
const SESSION_TTL_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000; // 30 ngày
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 phút
const OTP_TTL_MS = 10 * 60 * 1000; // 10 phút
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 phút

function sanitizeText(input: unknown, maxLength: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

function validateEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

function validateUsername(username: string): boolean {
  if (typeof username !== 'string') return false;
  return /^[a-zA-Z0-9._-]{3,32}$/.test(username.trim());
}

function isValidIsoDate(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === val;
}

function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val);
}

function validateReceiptDataUrl(dataUrl: unknown): string | undefined {
  if (dataUrl === undefined || dataUrl === null || dataUrl === '') return undefined;
  if (typeof dataUrl !== 'string') return undefined;
  if (dataUrl.length > 2 * 1024 * 1024) {
    throw new LocalStoreError('Ảnh hóa đơn vượt quá dung lượng cho phép (tối đa 2MB).', 400);
  }
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
    throw new LocalStoreError(
      'Định dạng ảnh hóa đơn không hợp lệ (chỉ chấp nhận PNG, JPG, WEBP).',
      400
    );
  }
  return dataUrl;
}

function toPublicUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    monthlyBudgetTotal: user.monthlyBudgetTotal,
    totpEnabled: Boolean(user.totpEnabled),
    onboardingCompleted: Boolean(user.onboardingCompleted),
    createdAt: user.createdAt,
  };
}

function cloneDefaultCategories(userId: string): CategoryItem[] {
  return DEFAULT_CATEGORIES.map((c) => ({
    ...c,
    id: `${c.id}_${userId.slice(-6)}`,
  }));
}

function emptyWorkspace(userId: string): StoredWorkspace {
  return {
    transactions: [],
    categories: cloneDefaultCategories(userId),
    goals: [],
    goalContributions: [],
    bills: [],
    bankAccount: null,
  };
}

function sampleWorkspace(userId: string, existingBank: BankAccount | null): StoredWorkspace {
  return {
    transactions: DEFAULT_TRANSACTIONS.map((tx) => ({
      ...tx,
      id: generateId('tx'),
    })),
    categories: cloneDefaultCategories(userId),
    goals: DEFAULT_GOALS.map((g) => ({
      ...g,
      id: generateId('goal'),
      contributedToday: 0,
      lastContributionDate: undefined,
    })),
    goalContributions: [],
    bills: DEFAULT_BILLS.map((b) => ({
      ...b,
      id: generateId('bill'),
    })),
    bankAccount: existingBank,
  };
}

function currentUserAgent(): string {
  if (typeof navigator !== 'undefined' && navigator.userAgent) {
    return sanitizeText(navigator.userAgent, 240);
  }
  return 'Trình duyệt cục bộ';
}

function parseBankPayload(body: Record<string, unknown> | undefined) {
  const bankCode = sanitizeText(body?.bankCode, 20).toUpperCase();
  const bankName = sanitizeText(body?.bankName, 80);
  const rawNumber = String(body?.accountNumber ?? '');
  const rawHolder = String(body?.accountHolder ?? '');

  const check = validateBankAccountInput({
    bankName,
    accountNumber: rawNumber,
    accountHolder: rawHolder,
  });
  if (!check.valid) {
    throw new LocalStoreError(check.error || 'Thông tin tài khoản ngân hàng không hợp lệ.', 400);
  }
  return {
    bankCode: bankCode || bankName.slice(0, 10).toUpperCase(),
    bankName,
    accountNumber: check.cleanNumber,
    accountHolder: normalizeAccountHolderName(check.cleanHolder).trim().slice(0, 80),
  };
}

export class LocalExpenseStore {
  private storage: StorageLike;
  private nowFn: () => number;

  constructor(storage: StorageLike, nowFn: () => number = () => Date.now()) {
    this.storage = storage;
    this.nowFn = nowFn;
  }

  private readJson<T>(key: string, fallback: T): T {
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private writeJson(key: string, value: unknown): void {
    try {
      this.storage.setItem(key, JSON.stringify(value));
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'QuotaExceededError') {
        throw new LocalStoreError(
          'Bộ nhớ trình duyệt (localStorage) đã đầy. Hãy xóa bớt ảnh hóa đơn đính kèm.',
          507
        );
      }
      throw new LocalStoreError('Không thể lưu dữ liệu vào localStorage.', 500);
    }
  }

  private getUsers(): StoredUser[] {
    return this.readJson<StoredUser[]>(KEYS.users, []);
  }

  private saveUsers(users: StoredUser[]): void {
    this.writeJson(KEYS.users, users);
  }

  private getSessions(): StoredSession[] {
    return this.readJson<StoredSession[]>(KEYS.sessions, []);
  }

  private saveSessions(sessions: StoredSession[]): void {
    this.writeJson(KEYS.sessions, sessions);
  }

  private getActiveSessionId(): string | null {
    try {
      return this.storage.getItem(KEYS.activeSession);
    } catch {
      return null;
    }
  }

  private setActiveSessionId(sessionId: string | null): void {
    if (sessionId) {
      this.storage.setItem(KEYS.activeSession, sessionId);
    } else {
      this.storage.removeItem(KEYS.activeSession);
    }
  }

  private getResetOtps(): StoredResetOtp[] {
    return this.readJson<StoredResetOtp[]>(KEYS.resetOtps, []);
  }

  private saveResetOtps(items: StoredResetOtp[]): void {
    this.writeJson(KEYS.resetOtps, items);
  }

  private getChallenges(): StoredChallenge[] {
    return this.readJson<StoredChallenge[]>(KEYS.challenges, []);
  }

  private saveChallenges(items: StoredChallenge[]): void {
    this.writeJson(KEYS.challenges, items);
  }

  private getAllWorkspaces(): Record<string, StoredWorkspace> {
    return this.readJson<Record<string, StoredWorkspace>>(KEYS.workspaces, {});
  }

  private getWorkspace(userId: string): StoredWorkspace {
    const all = this.getAllWorkspaces();
    const existing = all[userId];
    if (!existing) {
      const fresh = emptyWorkspace(userId);
      all[userId] = fresh;
      this.writeJson(KEYS.workspaces, all);
      return fresh;
    }
    return {
      transactions: Array.isArray(existing.transactions) ? existing.transactions : [],
      categories:
        Array.isArray(existing.categories) && existing.categories.length > 0
          ? existing.categories
          : cloneDefaultCategories(userId),
      goals: Array.isArray(existing.goals) ? existing.goals : [],
      goalContributions: Array.isArray(existing.goalContributions)
        ? existing.goalContributions
        : [],
      bills: Array.isArray(existing.bills) ? existing.bills : [],
      bankAccount: existing.bankAccount ?? null,
    };
  }

  private saveWorkspace(userId: string, ws: StoredWorkspace): void {
    const all = this.getAllWorkspaces();
    all[userId] = ws;
    this.writeJson(KEYS.workspaces, all);
  }

  private createSession(userId: string, rememberMe: boolean): StoredSession {
    const now = this.nowFn();
    const ttl = rememberMe ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_DEFAULT_MS;
    const session: StoredSession = {
      id: generateId('ses'),
      userId,
      userAgent: currentUserAgent(),
      ip: 'Trình duyệt này',
      rememberMe,
      expiresAt: now + ttl,
      revokedAt: null,
      createdAt: now,
      lastUsedAt: now,
    };
    const sessions = this.getSessions();
    sessions.push(session);
    this.saveSessions(sessions);
    this.setActiveSessionId(session.id);
    return session;
  }

  private requireAuth(): { user: StoredUser; session: StoredSession } {
    const sid = this.getActiveSessionId();
    if (!sid) {
      throw new LocalStoreError('Bạn cần đăng nhập để tiếp tục.', 401);
    }
    const sessions = this.getSessions();
    const idx = sessions.findIndex((s) => s.id === sid);
    const session = idx >= 0 ? sessions[idx] : undefined;
    const now = this.nowFn();

    if (!session || session.revokedAt !== null || session.expiresAt <= now) {
      this.setActiveSessionId(null);
      throw new LocalStoreError('Phiên đăng nhập không còn hiệu lực.', 401);
    }

    const user = this.getUsers().find((u) => u.id === session.userId);
    if (!user) {
      this.setActiveSessionId(null);
      throw new LocalStoreError('Tài khoản không tồn tại.', 401);
    }

    // Cập nhật lastUsedAt mỗi > 60 giây để tránh ghi localStorage liên tục
    if (now - session.lastUsedAt > 60_000) {
      sessions[idx] = { ...session, lastUsedAt: now };
      this.saveSessions(sessions);
    }

    return { user, session };
  }

  private enrichGoal(goal: SavingsGoal, contributions: StoredGoalContribution[], todayIso: string): SavingsGoal {
    let contributedToday = 0;
    for (const c of contributions) {
      if (c.goalId === goal.id && c.date === todayIso) {
        contributedToday += c.amount;
      }
    }
    return {
      ...goal,
      contributedToday,
      lastContributionDate: contributedToday > 0 ? todayIso : goal.lastContributionDate,
    };
  }

  private buildWorkspaceResponse(
    user: StoredUser,
    todayIso: string = getTodayISO()
  ): AppState & { user: AuthUser } {
    const ws = this.getWorkspace(user.id);
    const sortedTransactions = [...ws.transactions].sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      if (cmp !== 0) return cmp;
      return b.createdAt - a.createdAt;
    });
    const enrichedGoals = ws.goals.map((g) =>
      this.enrichGoal(g, ws.goalContributions, todayIso)
    );
    return {
      user: toPublicUser(user),
      transactions: sortedTransactions,
      categories: ws.categories,
      goals: enrichedGoals,
      bills: ws.bills,
      bankAccount: ws.bankAccount,
      profile: {
        name: user.name,
        email: user.email,
        monthlyBudgetTotal: user.monthlyBudgetTotal,
      },
    };
  }

  // ---- Route Dispatcher ----
  async handleRequest<T>(
    rawPath: string,
    method: string = 'GET',
    rawBody?: unknown
  ): Promise<T> {
    const path = rawPath.split('?')[0];
    const upperMethod = method.toUpperCase();
    const body =
      rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {};

    // ---------- AUTH ----------
    if (upperMethod === 'POST' && path === '/api/auth/register') {
      return (await this.register(body)) as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/login') {
      return (await this.login(body)) as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/verify-2fa') {
      return this.verify2fa(body) as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/refresh') {
      return this.refreshSession() as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/logout') {
      return this.logout() as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/forgot-password') {
      return this.forgotPassword(body) as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/reset-password') {
      return (await this.resetPassword(body)) as T;
    }
    if (upperMethod === 'GET' && path === '/api/auth/me') {
      const { user, session } = this.requireAuth();
      return { user: toPublicUser(user), currentSessionId: session.id } as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/change-password') {
      return (await this.changePassword(body)) as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/2fa/setup') {
      return (await this.setup2fa()) as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/2fa/enable') {
      return this.enable2fa(body) as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/2fa/disable') {
      return (await this.disable2fa(body)) as T;
    }
    if (upperMethod === 'GET' && path === '/api/auth/sessions') {
      return this.listSessions() as T;
    }
    if (upperMethod === 'POST' && path === '/api/auth/sessions/revoke-others') {
      return this.revokeOtherSessions() as T;
    }
    const sessionDelMatch = /^\/api\/auth\/sessions\/([^/]+)$/.exec(path);
    if (upperMethod === 'DELETE' && sessionDelMatch) {
      return this.revokeSession(decodeURIComponent(sessionDelMatch[1])) as T;
    }

    // ---------- WORKSPACE & ONBOARDING ----------
    if (upperMethod === 'GET' && path === '/api/workspace') {
      const { user } = this.requireAuth();
      return this.buildWorkspaceResponse(user) as T;
    }
    if (upperMethod === 'POST' && path === '/api/workspace/reset-sample') {
      return this.resetSampleData() as T;
    }
    if (upperMethod === 'POST' && path === '/api/onboarding/complete') {
      return this.completeOnboarding(body) as T;
    }

    // ---------- TRANSACTIONS ----------
    if (upperMethod === 'POST' && path === '/api/transactions') {
      return this.createTransaction(body) as T;
    }
    const txMatch = /^\/api\/transactions\/([^/]+)$/.exec(path);
    if (txMatch) {
      const txId = decodeURIComponent(txMatch[1]);
      if (upperMethod === 'GET') return this.getTransaction(txId) as T;
      if (upperMethod === 'PUT') return this.updateTransaction(txId, body) as T;
      if (upperMethod === 'DELETE') return this.deleteTransaction(txId) as T;
    }

    // ---------- CATEGORIES ----------
    if (upperMethod === 'POST' && path === '/api/categories') {
      return this.createCategory(body) as T;
    }
    const catBudgetMatch = /^\/api\/categories\/([^/]+)\/budget$/.exec(path);
    if (upperMethod === 'PATCH' && catBudgetMatch) {
      return this.updateCategoryBudget(decodeURIComponent(catBudgetMatch[1]), body) as T;
    }
    const catDelMatch = /^\/api\/categories\/([^/]+)$/.exec(path);
    if (upperMethod === 'DELETE' && catDelMatch) {
      return this.deleteCategory(decodeURIComponent(catDelMatch[1])) as T;
    }

    // ---------- GOALS ----------
    if (upperMethod === 'POST' && path === '/api/goals') {
      return this.createGoal(body) as T;
    }
    const goalContribMatch = /^\/api\/goals\/([^/]+)\/contribute$/.exec(path);
    if (upperMethod === 'POST' && goalContribMatch) {
      return this.contributeGoal(decodeURIComponent(goalContribMatch[1]), body) as T;
    }
    const goalWithdrawMatch = /^\/api\/goals\/([^/]+)\/withdraw$/.exec(path);
    if (upperMethod === 'POST' && goalWithdrawMatch) {
      return this.withdrawGoal(decodeURIComponent(goalWithdrawMatch[1]), body) as T;
    }
    const goalMatch = /^\/api\/goals\/([^/]+)$/.exec(path);
    if (goalMatch) {
      const goalId = decodeURIComponent(goalMatch[1]);
      if (upperMethod === 'PATCH') return this.updateGoal(goalId, body) as T;
      if (upperMethod === 'DELETE') return this.deleteGoal(goalId) as T;
    }

    // ---------- BANK ACCOUNT ----------
    if (path === '/api/bank-account') {
      const { user } = this.requireAuth();
      if (upperMethod === 'GET') {
        return { bankAccount: this.getWorkspace(user.id).bankAccount } as T;
      }
      if (upperMethod === 'PUT') {
        return this.saveBankAccount(body) as T;
      }
      if (upperMethod === 'DELETE') {
        return this.deleteBankAccount() as T;
      }
    }

    // ---------- BILLS ----------
    const billPayMatch = /^\/api\/bills\/([^/]+)\/pay$/.exec(path);
    if (upperMethod === 'POST' && billPayMatch) {
      return this.payBill(decodeURIComponent(billPayMatch[1])) as T;
    }

    // ---------- PROFILE ----------
    if (upperMethod === 'PUT' && path === '/api/profile') {
      return this.updateProfile(body) as T;
    }

    throw new LocalStoreError(`Không tìm thấy chức năng (${upperMethod} ${path}).`, 404);
  }

  // ---- Auth Implementations ----
  private async register(body: Record<string, unknown>) {
    const name = sanitizeText(body.name, 80);
    const username = sanitizeText(body.username, 32).toLowerCase();
    const email = sanitizeText(body.email, 160).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!name || name.length < 2) {
      throw new LocalStoreError('Vui lòng nhập họ tên hợp lệ (tối thiểu 2 ký tự).', 400);
    }
    if (!validateUsername(username)) {
      throw new LocalStoreError(
        'Tên đăng nhập gồm 3–32 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.',
        400
      );
    }
    if (!validateEmail(email)) {
      throw new LocalStoreError('Định dạng email không hợp lệ.', 400);
    }
    const pwdCheck = evaluatePasswordStrength(password);
    if (!pwdCheck.valid) {
      throw new LocalStoreError('Mật khẩu chưa đạt yêu cầu bảo mật tối thiểu.', 400);
    }
    if (password !== confirmPassword) {
      throw new LocalStoreError('Mật khẩu xác nhận không khớp.', 400);
    }

    const users = this.getUsers();
    if (users.some((u) => u.email === email || u.username === username)) {
      throw new LocalStoreError(
        'Email hoặc tên đăng nhập này đã được sử dụng. Vui lòng chọn thông tin khác.',
        409
      );
    }

    const passwordHash = await hashPassword(password);
    const now = this.nowFn();
    const user: StoredUser = {
      id: generateId('usr'),
      username,
      email,
      name,
      passwordHash,
      monthlyBudgetTotal: 0,
      totpSecret: null,
      totpPendingSecret: null,
      totpEnabled: false,
      onboardingCompleted: false,
      failedAttempts: 0,
      lockedUntil: null,
      createdAt: now,
    };

    users.push(user);
    this.saveUsers(users);
    this.saveWorkspace(user.id, emptyWorkspace(user.id));
    this.createSession(user.id, true);

    return { user: toPublicUser(user) };
  }

  private async login(body: Record<string, unknown>) {
    const identifier = sanitizeText(body.identifier, 160).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const rememberMe = Boolean(body.rememberMe);

    if (!identifier || !password) {
      throw new LocalStoreError('Vui lòng nhập đầy đủ tài khoản và mật khẩu.', 400);
    }

    const users = this.getUsers();
    const idx = users.findIndex((u) => u.email === identifier || u.username === identifier);
    const genericError = 'Thông tin đăng nhập không chính xác. Vui lòng kiểm tra lại.';

    if (idx < 0) {
      throw new LocalStoreError(genericError, 401);
    }

    const user = users[idx];
    const now = this.nowFn();
    if (user.lockedUntil && user.lockedUntil > now) {
      const waitMinutes = Math.max(1, Math.ceil((user.lockedUntil - now) / 60_000));
      throw new LocalStoreError(
        `Tài khoản tạm khóa bảo vệ sau nhiều lần đăng nhập sai. Vui lòng thử lại sau ${waitMinutes} phút.`,
        423
      );
    }

    const match = await verifyPassword(password, user.passwordHash);
    if (!match) {
      const prevAttempts = user.lockedUntil && user.lockedUntil <= now ? 0 : user.failedAttempts;
      const nextAttempts = prevAttempts + 1;
      if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        users[idx] = { ...user, failedAttempts: 0, lockedUntil: now + LOCKOUT_DURATION_MS };
        this.saveUsers(users);
        throw new LocalStoreError(
          'Tài khoản đã tạm khóa 15 phút sau 5 lần đăng nhập sai liên tiếp để bảo vệ an toàn.',
          423
        );
      }
      users[idx] = { ...user, failedAttempts: nextAttempts, lockedUntil: null };
      this.saveUsers(users);
      throw new LocalStoreError(genericError, 401);
    }

    users[idx] = { ...user, failedAttempts: 0, lockedUntil: null };
    this.saveUsers(users);

    if (user.totpEnabled && user.totpSecret) {
      const token = generateOpaqueToken(20);
      const challenges = this.getChallenges().filter((c) => c.expiresAt > now);
      challenges.push({
        token,
        userId: user.id,
        rememberMe,
        expiresAt: now + CHALLENGE_TTL_MS,
      });
      this.saveChallenges(challenges);
      return { requires2FA: true, challengeToken: token };
    }

    this.createSession(user.id, rememberMe);
    return { requires2FA: false, user: toPublicUser(users[idx]) };
  }

  private verify2fa(body: Record<string, unknown>) {
    const token = typeof body.challengeToken === 'string' ? body.challengeToken : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const now = this.nowFn();

    const challenges = this.getChallenges();
    const challenge = challenges.find((c) => c.token === token && c.expiresAt > now);
    if (!challenge) {
      throw new LocalStoreError('Phiên xác thực 2FA đã hết hạn. Vui lòng đăng nhập lại.', 401);
    }

    const user = this.getUsers().find((u) => u.id === challenge.userId);
    if (!user || !user.totpEnabled || !user.totpSecret) {
      throw new LocalStoreError('Yêu cầu xác thực không hợp lệ.', 401);
    }
    if (!verifyTotpCode(user.totpSecret, code, 1, now)) {
      throw new LocalStoreError('Mã OTP 6 chữ số không đúng hoặc đã hết hạn.', 401);
    }

    this.saveChallenges(challenges.filter((c) => c.token !== token && c.expiresAt > now));
    this.createSession(user.id, challenge.rememberMe);
    return { user: toPublicUser(user) };
  }

  private refreshSession() {
    const { user, session } = this.requireAuth();
    const now = this.nowFn();
    const ttl = session.rememberMe ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_DEFAULT_MS;
    const sessions = this.getSessions();
    const idx = sessions.findIndex((s) => s.id === session.id);
    if (idx >= 0) {
      sessions[idx] = { ...session, expiresAt: now + ttl, lastUsedAt: now };
      this.saveSessions(sessions);
    }
    return { user: toPublicUser(user) };
  }

  private logout() {
    const sid = this.getActiveSessionId();
    if (sid) {
      const sessions = this.getSessions();
      const idx = sessions.findIndex((s) => s.id === sid);
      if (idx >= 0 && sessions[idx].revokedAt === null) {
        sessions[idx] = { ...sessions[idx], revokedAt: this.nowFn() };
        this.saveSessions(sessions);
      }
    }
    this.setActiveSessionId(null);
    return { ok: true };
  }

  private forgotPassword(body: Record<string, unknown>) {
    const identifier = sanitizeText(body.identifier, 160).toLowerCase();
    if (!identifier) {
      throw new LocalStoreError('Vui lòng nhập email hoặc tên đăng nhập.', 400);
    }
    const genericMsg =
      'Nếu tài khoản tồn tại trên trình duyệt này, mã OTP đặt lại mật khẩu (hiệu lực 10 phút) đã được tạo.';

    const user = this.getUsers().find((u) => u.email === identifier || u.username === identifier);
    if (!user) {
      return { message: genericMsg };
    }

    const otp = generateNumericOtp(6);
    const now = this.nowFn();
    const otps = this.getResetOtps().map((item) =>
      item.userId === user.id && item.usedAt === null ? { ...item, usedAt: now } : item
    );
    otps.push({
      id: generateId('otp'),
      userId: user.id,
      otpHash: sha256Hex(`${user.id}:${otp}`),
      expiresAt: now + OTP_TTL_MS,
      usedAt: null,
      attempts: 0,
      createdAt: now,
    });
    this.saveResetOtps(otps);

    return { message: genericMsg, previewOtp: otp, expiresInMinutes: 10 };
  }

  private async resetPassword(body: Record<string, unknown>) {
    const identifier = sanitizeText(body.identifier, 160).toLowerCase();
    const otp = sanitizeText(body.otp, 12);
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!identifier || !/^\d{6}$/.test(otp)) {
      throw new LocalStoreError('Mã OTP 6 chữ số hoặc tài khoản không hợp lệ.', 400);
    }
    if (!evaluatePasswordStrength(newPassword).valid) {
      throw new LocalStoreError('Mật khẩu mới chưa đạt yêu cầu bảo mật tối thiểu.', 400);
    }
    if (newPassword !== confirmPassword) {
      throw new LocalStoreError('Mật khẩu xác nhận không khớp.', 400);
    }

    const users = this.getUsers();
    const userIdx = users.findIndex((u) => u.email === identifier || u.username === identifier);
    const genericFail = 'Mã OTP không đúng hoặc đã hết hạn.';
    if (userIdx < 0) {
      throw new LocalStoreError(genericFail, 400);
    }
    const user = users[userIdx];
    const now = this.nowFn();

    const otps = this.getResetOtps();
    let latestIdx = -1;
    for (let i = otps.length - 1; i >= 0; i -= 1) {
      if (otps[i].userId === user.id && otps[i].usedAt === null) {
        latestIdx = i;
        break;
      }
    }
    const otpRow = latestIdx >= 0 ? otps[latestIdx] : undefined;
    if (!otpRow || otpRow.expiresAt <= now || otpRow.attempts >= 5) {
      throw new LocalStoreError(genericFail, 400);
    }

    const providedHash = sha256Hex(`${user.id}:${otp}`);
    if (providedHash !== otpRow.otpHash) {
      otps[latestIdx] = { ...otpRow, attempts: otpRow.attempts + 1 };
      this.saveResetOtps(otps);
      throw new LocalStoreError(genericFail, 400);
    }

    const newHash = await hashPassword(newPassword);
    otps[latestIdx] = { ...otpRow, usedAt: now };
    this.saveResetOtps(otps);

    users[userIdx] = {
      ...user,
      passwordHash: newHash,
      failedAttempts: 0,
      lockedUntil: null,
    };
    this.saveUsers(users);

    // Thu hồi toàn bộ phiên cũ
    const sessions = this.getSessions().map((s) =>
      s.userId === user.id && s.revokedAt === null ? { ...s, revokedAt: now } : s
    );
    this.saveSessions(sessions);
    this.setActiveSessionId(null);

    return { ok: true, message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.' };
  }

  private async changePassword(body: Record<string, unknown>) {
    const { user, session } = this.requireAuth();
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) {
      throw new LocalStoreError('Mật khẩu hiện tại không chính xác.', 401);
    }
    if (!evaluatePasswordStrength(newPassword).valid) {
      throw new LocalStoreError('Mật khẩu mới chưa đạt yêu cầu bảo mật tối thiểu.', 400);
    }
    if (newPassword !== confirmPassword) {
      throw new LocalStoreError('Mật khẩu mới xác nhận không khớp.', 400);
    }
    if (newPassword === currentPassword) {
      throw new LocalStoreError('Mật khẩu mới phải khác mật khẩu hiện tại.', 400);
    }

    const nextHash = await hashPassword(newPassword);
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === user.id);
    users[idx] = { ...user, passwordHash: nextHash };
    this.saveUsers(users);

    const now = this.nowFn();
    const sessions = this.getSessions().map((s) =>
      s.userId === user.id && s.id !== session.id && s.revokedAt === null
        ? { ...s, revokedAt: now }
        : s
    );
    this.saveSessions(sessions);

    return {
      ok: true,
      message: 'Đổi mật khẩu thành công. Các phiên đăng nhập khác đã được thu hồi.',
    };
  }

  private async setup2fa() {
    const { user } = this.requireAuth();
    const secret = generateTotpSecret();
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === user.id);
    users[idx] = { ...user, totpPendingSecret: secret };
    this.saveUsers(users);
    return buildTotpSetupPayload(user.email, secret);
  }

  private enable2fa(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!user.totpPendingSecret) {
      throw new LocalStoreError('Bạn chưa khởi tạo thiết lập 2FA.', 400);
    }
    if (!verifyTotpCode(user.totpPendingSecret, code, 1, this.nowFn())) {
      throw new LocalStoreError('Mã xác thực 6 chữ số không chính xác.', 400);
    }
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === user.id);
    const updated: StoredUser = {
      ...user,
      totpSecret: user.totpPendingSecret,
      totpPendingSecret: null,
      totpEnabled: true,
    };
    users[idx] = updated;
    this.saveUsers(users);
    return { ok: true, user: toPublicUser(updated) };
  }

  private async disable2fa(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const password = typeof body.password === 'string' ? body.password : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const pwdOk = await verifyPassword(password, user.passwordHash);
    if (!pwdOk) {
      throw new LocalStoreError('Mật khẩu xác nhận không chính xác.', 401);
    }
    if (user.totpEnabled && user.totpSecret && !verifyTotpCode(user.totpSecret, code, 1, this.nowFn())) {
      throw new LocalStoreError('Mã OTP 6 chữ số không đúng.', 400);
    }
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === user.id);
    const updated: StoredUser = {
      ...user,
      totpSecret: null,
      totpPendingSecret: null,
      totpEnabled: false,
    };
    users[idx] = updated;
    this.saveUsers(users);
    return { ok: true, user: toPublicUser(updated) };
  }

  private listSessions() {
    const { user, session } = this.requireAuth();
    const now = this.nowFn();
    const sessions: SessionInfo[] = this.getSessions()
      .filter((s) => s.userId === user.id && s.revokedAt === null && s.expiresAt > now)
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
      .map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        ip: s.ip,
        rememberMe: s.rememberMe,
        expiresAt: s.expiresAt,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        isCurrent: s.id === session.id,
      }));
    return { sessions };
  }

  private revokeSession(sessionId: string) {
    const { user, session } = this.requireAuth();
    const sessions = this.getSessions();
    const idx = sessions.findIndex(
      (s) => s.id === sessionId && s.userId === user.id && s.revokedAt === null
    );
    if (idx < 0) {
      throw new LocalStoreError('Không tìm thấy phiên đăng nhập thuộc tài khoản của bạn.', 404);
    }
    sessions[idx] = { ...sessions[idx], revokedAt: this.nowFn() };
    this.saveSessions(sessions);
    const revokedCurrent = sessionId === session.id;
    if (revokedCurrent) {
      this.setActiveSessionId(null);
    }
    return { ok: true, revokedCurrent };
  }

  private revokeOtherSessions() {
    const { user, session } = this.requireAuth();
    const now = this.nowFn();
    let revokedCount = 0;
    const sessions = this.getSessions().map((s) => {
      if (s.userId === user.id && s.id !== session.id && s.revokedAt === null) {
        revokedCount += 1;
        return { ...s, revokedAt: now };
      }
      return s;
    });
    this.saveSessions(sessions);
    return { ok: true, revokedCount };
  }

  // ---- Workspace & Onboarding ----
  private resetSampleData() {
    const { user } = this.requireAuth();
    const existingWs = this.getWorkspace(user.id);
    const nextWs = sampleWorkspace(user.id, existingWs.bankAccount);
    this.saveWorkspace(user.id, nextWs);

    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === user.id);
    const updatedUser: StoredUser = {
      ...user,
      monthlyBudgetTotal: 10_000_000,
      onboardingCompleted: true,
    };
    users[idx] = updatedUser;
    this.saveUsers(users);

    return this.buildWorkspaceResponse(updatedUser);
  }

  private completeOnboarding(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const monthlyIncome = Math.round(Number(body.monthlyIncome));
    const incomeTitle = sanitizeText(body.incomeTitle, 100) || 'Lương tháng này';
    const rawBudget = body.monthlyBudgetTotal;
    const monthlyBudgetTotal =
      rawBudget !== undefined && Number.isFinite(Number(rawBudget)) && Number(rawBudget) >= 0
        ? Math.round(Number(rawBudget))
        : Math.round(monthlyIncome * 0.6);
    const rawGoals = Array.isArray(body.goals) ? body.goals : [];
    const todayIso = isValidIsoDate(body.date) ? body.date : getTodayISO();

    if (!Number.isFinite(monthlyIncome) || monthlyIncome <= 0 || monthlyIncome > 100_000_000_000) {
      throw new LocalStoreError('Vui lòng nhập số thu nhập hợp lệ (lớn hơn 0 đ).', 400);
    }
    if (monthlyBudgetTotal > 100_000_000_000) {
      throw new LocalStoreError('Hạn mức ngân sách không hợp lệ.', 400);
    }

    const ws = this.getWorkspace(user.id);
    const now = this.nowFn();

    ws.transactions.unshift({
      id: generateId('tx'),
      title: incomeTitle,
      amount: monthlyIncome,
      type: 'income',
      category: 'Lương',
      date: todayIso,
      note: 'Thu nhập khởi tạo ban đầu',
      createdAt: now,
    });

    for (const g of rawGoals.slice(0, 10)) {
      const rec = g as Record<string, unknown>;
      const name = sanitizeText(rec?.name, 100);
      const targetAmount = Math.round(Number(rec?.targetAmount));
      const deadline = isValidIsoDate(rec?.deadline) ? rec.deadline : '2027-06-30';
      const note = sanitizeText(rec?.note, 240) || undefined;
      const dailySplitEnabled = Boolean(rec?.dailySplitEnabled);
      if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0 || targetAmount > 100_000_000_000) {
        continue;
      }
      ws.goals.push({
        id: generateId('goal'),
        name,
        targetAmount,
        currentAmount: 0,
        deadline,
        note,
        dailySplitEnabled,
        contributedToday: 0,
      });
    }

    this.saveWorkspace(user.id, ws);

    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === user.id);
    const updatedUser: StoredUser = {
      ...user,
      monthlyBudgetTotal,
      onboardingCompleted: true,
    };
    users[idx] = updatedUser;
    this.saveUsers(users);

    return this.buildWorkspaceResponse(updatedUser, todayIso);
  }

  // ---- Transactions ----
  private createTransaction(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const title = sanitizeText(body.title, 120);
    const amount = Number(body.amount);
    const type = body.type;
    const category = sanitizeText(body.category, 60);
    const date = body.date;
    const note = sanitizeText(body.note, 500) || undefined;
    const receiptName = sanitizeText(body.receiptName, 160) || undefined;
    const receiptDataUrl = validateReceiptDataUrl(body.receiptDataUrl);

    if (!title) throw new LocalStoreError('Vui lòng nhập tên khoản tiền.', 400);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
      throw new LocalStoreError('Số tiền phải lớn hơn 0.', 400);
    }
    if (type !== 'income' && type !== 'expense') {
      throw new LocalStoreError('Loại giao dịch chỉ hỗ trợ Thu nhập hoặc Chi tiêu.', 400);
    }
    if (!category) throw new LocalStoreError('Vui lòng chọn danh mục.', 400);
    if (!isValidIsoDate(date)) throw new LocalStoreError('Ngày giao dịch không hợp lệ.', 400);

    const tx: Transaction = {
      id: generateId('tx'),
      title,
      amount: Math.round(amount),
      type,
      category,
      date,
      note,
      receiptName,
      receiptDataUrl,
      createdAt: this.nowFn(),
    };

    const ws = this.getWorkspace(user.id);
    ws.transactions.unshift(tx);
    this.saveWorkspace(user.id, ws);
    return { transaction: tx };
  }

  private getTransaction(id: string) {
    const { user } = this.requireAuth();
    const tx = this.getWorkspace(user.id).transactions.find((t) => t.id === id);
    if (!tx) throw new LocalStoreError('Không tìm thấy giao dịch.', 404);
    return { transaction: tx };
  }

  private updateTransaction(id: string, body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const ws = this.getWorkspace(user.id);
    const idx = ws.transactions.findIndex((t) => t.id === id);
    if (idx < 0) throw new LocalStoreError('Không tìm thấy giao dịch.', 404);

    const title = sanitizeText(body.title, 120);
    const amount = Number(body.amount);
    const type = body.type;
    const category = sanitizeText(body.category, 60);
    const date = body.date;
    const note = sanitizeText(body.note, 500) || undefined;
    const receiptName = sanitizeText(body.receiptName, 160) || undefined;
    const receiptDataUrl = validateReceiptDataUrl(body.receiptDataUrl);

    if (!title || !Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
      throw new LocalStoreError('Thông tin tên hoặc số tiền không hợp lệ.', 400);
    }
    if (type !== 'income' && type !== 'expense') {
      throw new LocalStoreError('Loại giao dịch không hợp lệ.', 400);
    }
    if (!category || !isValidIsoDate(date)) {
      throw new LocalStoreError('Danh mục hoặc ngày giao dịch không hợp lệ.', 400);
    }

    const updated: Transaction = {
      id,
      title,
      amount: Math.round(amount),
      type,
      category,
      date,
      note,
      receiptName,
      receiptDataUrl,
      createdAt: ws.transactions[idx].createdAt,
    };
    ws.transactions[idx] = updated;
    this.saveWorkspace(user.id, ws);
    return { transaction: updated };
  }

  private deleteTransaction(id: string) {
    const { user } = this.requireAuth();
    const ws = this.getWorkspace(user.id);
    const next = ws.transactions.filter((t) => t.id !== id);
    if (next.length === ws.transactions.length) {
      throw new LocalStoreError('Không tìm thấy giao dịch.', 404);
    }
    ws.transactions = next;
    this.saveWorkspace(user.id, ws);
    return { ok: true };
  }

  // ---- Categories ----
  private createCategory(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const name = sanitizeText(body.name, 50);
    const type = body.type;
    const color = isValidHexColor(body.color) ? body.color : '#64748b';
    const budget = type === 'expense' ? Math.max(0, Math.round(Number(body.budget) || 0)) : 0;

    if (!name) throw new LocalStoreError('Vui lòng nhập tên danh mục.', 400);
    if (type !== 'income' && type !== 'expense') {
      throw new LocalStoreError('Loại danh mục không hợp lệ.', 400);
    }

    const ws = this.getWorkspace(user.id);
    if (ws.categories.some((c) => c.type === type && c.name.toLowerCase() === name.toLowerCase())) {
      throw new LocalStoreError('Danh mục này đã tồn tại.', 409);
    }

    const category: CategoryItem = {
      id: generateId('cat'),
      name,
      type,
      color,
      budget,
    };
    ws.categories.push(category);
    this.saveWorkspace(user.id, ws);
    return { category };
  }

  private updateCategoryBudget(id: string, body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const budget = Math.round(Number(body.budget));
    if (!Number.isFinite(budget) || budget < 0 || budget > 100_000_000_000) {
      throw new LocalStoreError('Hạn mức ngân sách không hợp lệ.', 400);
    }
    const ws = this.getWorkspace(user.id);
    const idx = ws.categories.findIndex((c) => c.id === id);
    if (idx < 0) throw new LocalStoreError('Không tìm thấy danh mục.', 404);
    ws.categories[idx] = { ...ws.categories[idx], budget };
    this.saveWorkspace(user.id, ws);
    return { ok: true, id, budget };
  }

  private deleteCategory(id: string) {
    const { user } = this.requireAuth();
    const ws = this.getWorkspace(user.id);
    const next = ws.categories.filter((c) => c.id !== id);
    if (next.length === ws.categories.length) {
      throw new LocalStoreError('Không tìm thấy danh mục.', 404);
    }
    ws.categories = next;
    this.saveWorkspace(user.id, ws);
    return { ok: true };
  }

  // ---- Goals ----
  private createGoal(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const name = sanitizeText(body.name, 100);
    const targetAmount = Math.round(Number(body.targetAmount));
    const currentAmount = Math.max(0, Math.round(Number(body.currentAmount) || 0));
    const deadline = isValidIsoDate(body.deadline) ? body.deadline : '2027-06-30';
    const note = sanitizeText(body.note, 240) || undefined;
    const dailySplitEnabled = Boolean(body.dailySplitEnabled);

    if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
      throw new LocalStoreError('Vui lòng nhập tên mục tiêu và số tiền đích hợp lệ.', 400);
    }

    const goal: SavingsGoal = {
      id: generateId('goal'),
      name,
      targetAmount,
      currentAmount,
      deadline,
      note,
      dailySplitEnabled,
      contributedToday: 0,
    };

    const ws = this.getWorkspace(user.id);
    ws.goals.push(goal);
    this.saveWorkspace(user.id, ws);
    return { goal };
  }

  private updateGoal(id: string, body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const ws = this.getWorkspace(user.id);
    const idx = ws.goals.findIndex((g) => g.id === id);
    if (idx < 0) throw new LocalStoreError('Không tìm thấy mục tiêu tiết kiệm.', 404);

    const existing = ws.goals[idx];
    const name = body.name !== undefined ? sanitizeText(body.name, 100) : existing.name;
    const targetAmount =
      body.targetAmount !== undefined ? Math.round(Number(body.targetAmount)) : existing.targetAmount;
    const currentAmount =
      body.currentAmount !== undefined
        ? Math.max(0, Math.round(Number(body.currentAmount)))
        : existing.currentAmount;
    const deadline =
      body.deadline !== undefined && isValidIsoDate(body.deadline)
        ? body.deadline
        : existing.deadline;
    const note =
      body.note !== undefined ? sanitizeText(body.note, 240) || undefined : existing.note;
    const dailySplitEnabled =
      body.dailySplitEnabled !== undefined
        ? Boolean(body.dailySplitEnabled)
        : Boolean(existing.dailySplitEnabled);

    if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
      throw new LocalStoreError('Tên mục tiêu hoặc số tiền đích không hợp lệ.', 400);
    }
    if (!Number.isFinite(currentAmount) || currentAmount < 0) {
      throw new LocalStoreError('Số tiền đã tích lũy không hợp lệ.', 400);
    }

    ws.goals[idx] = {
      ...existing,
      name,
      targetAmount,
      currentAmount,
      deadline,
      note,
      dailySplitEnabled,
    };
    this.saveWorkspace(user.id, ws);
    return { ok: true, goal: this.enrichGoal(ws.goals[idx], ws.goalContributions, getTodayISO()) };
  }

  private contributeGoal(id: string, body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const amount = Math.round(Number(body.amount));
    const todayIso = isValidIsoDate(body.date) ? body.date : getTodayISO();
    const isDailyQuick = Boolean(body.isDailyQuick);

    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
      throw new LocalStoreError('Số tiền đóng góp phải lớn hơn 0.', 400);
    }

    const ws = this.getWorkspace(user.id);
    const idx = ws.goals.findIndex((g) => g.id === id);
    if (idx < 0) throw new LocalStoreError('Không tìm thấy mục tiêu tiết kiệm.', 404);

    const now = this.nowFn();
    const goal = ws.goals[idx];
    const nextAmount = goal.currentAmount + amount;
    ws.goals[idx] = { ...goal, currentAmount: nextAmount };

    ws.goalContributions.push({
      id: generateId('gc'),
      goalId: id,
      amount,
      date: todayIso,
      createdAt: now,
    });

    if (!ws.categories.some((c) => c.type === 'expense' && c.name === 'Tiết kiệm')) {
      ws.categories.push({
        id: generateId('cat'),
        name: 'Tiết kiệm',
        type: 'expense',
        color: '#007766',
        budget: 0,
      });
    }

    const tx: Transaction = {
      id: generateId('tx'),
      title: `Góp tiết kiệm: ${goal.name}`.slice(0, 120),
      amount,
      type: 'expense',
      category: 'Tiết kiệm',
      date: todayIso,
      note: isDailyQuick ? 'Góp quỹ tiết kiệm theo ngày' : 'Đóng góp vào mục tiêu tiết kiệm',
      createdAt: now,
    };
    ws.transactions.unshift(tx);
    this.saveWorkspace(user.id, ws);

    return {
      ok: true,
      id,
      currentAmount: nextAmount,
      goal: this.enrichGoal(ws.goals[idx], ws.goalContributions, todayIso),
      transaction: tx,
    };
  }

  private withdrawGoal(id: string, body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const amount = Math.round(Number(body.amount));
    const reason = sanitizeText(body.reason, 200);
    const todayIso = isValidIsoDate(body.date) ? body.date : getTodayISO();
    const saveBankAccount = Boolean(body.saveBankAccount);

    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
      throw new LocalStoreError('Số tiền muốn rút phải lớn hơn 0 đ.', 400);
    }

    const ws = this.getWorkspace(user.id);
    const idx = ws.goals.findIndex((g) => g.id === id);
    if (idx < 0) throw new LocalStoreError('Không tìm thấy mục tiêu tiết kiệm.', 404);

    const goal = ws.goals[idx];
    if (amount > goal.currentAmount) {
      throw new LocalStoreError(
        `Số tiền rút vượt quá số dư hiện có (${formatVND(goal.currentAmount)}).`,
        400
      );
    }

    let bankInfo: {
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountHolder: string;
    } | null = null;

    if (body.bankAccount && typeof body.bankAccount === 'object') {
      bankInfo = parseBankPayload(body.bankAccount as Record<string, unknown>);
    } else if (ws.bankAccount) {
      bankInfo = {
        bankCode: ws.bankAccount.bankCode,
        bankName: ws.bankAccount.bankName,
        accountNumber: ws.bankAccount.accountNumber,
        accountHolder: ws.bankAccount.accountHolder,
      };
    }

    if (!bankInfo) {
      throw new LocalStoreError(
        'Vui lòng liên kết hoặc nhập thông tin tài khoản ngân hàng nhận tiền.',
        400
      );
    }

    const now = this.nowFn();
    ws.goals[idx] = { ...goal, currentAmount: goal.currentAmount - amount };

    if (saveBankAccount) {
      ws.bankAccount = {
        ...bankInfo,
        updatedAt: now,
      };
    }

    if (!ws.categories.some((c) => c.type === 'income' && c.name === 'Tiết kiệm')) {
      ws.categories.push({
        id: generateId('cat'),
        name: 'Tiết kiệm',
        type: 'income',
        color: '#007766',
        budget: 0,
      });
    }

    const txNote = `Chuyển về ${bankInfo.bankName} - STK ${bankInfo.accountNumber} (${bankInfo.accountHolder})${
      reason ? ` · Lý do: ${reason}` : ''
    }`.slice(0, 480);

    const tx: Transaction = {
      id: generateId('tx'),
      title: `Rút quỹ: ${goal.name}`.slice(0, 120),
      amount,
      type: 'income',
      category: 'Tiết kiệm',
      date: todayIso,
      note: txNote,
      createdAt: now,
    };
    ws.transactions.unshift(tx);
    this.saveWorkspace(user.id, ws);

    return {
      ok: true,
      goal: this.enrichGoal(ws.goals[idx], ws.goalContributions, todayIso),
      bankAccount: ws.bankAccount,
      message: `Đã xử lý lệnh rút ${formatVND(amount)} về tài khoản ${bankInfo.bankName} - ${bankInfo.accountNumber}`,
      transaction: tx,
    };
  }

  private deleteGoal(id: string) {
    const { user } = this.requireAuth();
    const ws = this.getWorkspace(user.id);
    const next = ws.goals.filter((g) => g.id !== id);
    if (next.length === ws.goals.length) {
      throw new LocalStoreError('Không tìm thấy mục tiêu tiết kiệm.', 404);
    }
    ws.goals = next;
    ws.goalContributions = ws.goalContributions.filter((gc) => gc.goalId !== id);
    this.saveWorkspace(user.id, ws);
    return { ok: true };
  }

  // ---- Bank Account ----
  private saveBankAccount(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const parsed = parseBankPayload(body);
    const ws = this.getWorkspace(user.id);
    ws.bankAccount = {
      ...parsed,
      updatedAt: this.nowFn(),
    };
    this.saveWorkspace(user.id, ws);
    return { bankAccount: ws.bankAccount };
  }

  private deleteBankAccount() {
    const { user } = this.requireAuth();
    const ws = this.getWorkspace(user.id);
    ws.bankAccount = null;
    this.saveWorkspace(user.id, ws);
    return { ok: true };
  }

  // ---- Bills ----
  private payBill(id: string) {
    const { user } = this.requireAuth();
    const ws = this.getWorkspace(user.id);
    const idx = ws.bills.findIndex((b) => b.id === id);
    if (idx < 0) throw new LocalStoreError('Không tìm thấy hóa đơn.', 404);
    const bill = ws.bills[idx];
    if (bill.paid) throw new LocalStoreError('Hóa đơn này đã được thanh toán.', 409);

    const dateStr = getTodayISO();
    const now = this.nowFn();
    ws.bills[idx] = { ...bill, paid: true };

    const tx: Transaction = {
      id: generateId('tx'),
      title: bill.title,
      amount: bill.amount,
      type: 'expense',
      category: bill.category,
      date: dateStr,
      note: 'Thanh toán từ nhắc nhở hóa đơn',
      createdAt: now,
    };
    ws.transactions.unshift(tx);
    this.saveWorkspace(user.id, ws);
    return { ok: true, billId: bill.id, transaction: tx };
  }

  // ---- Profile ----
  private updateProfile(body: Record<string, unknown>) {
    const { user } = this.requireAuth();
    const name = sanitizeText(body.name, 80);
    const email = sanitizeText(body.email, 160).toLowerCase();
    const monthlyBudgetTotal = Math.max(0, Math.round(Number(body.monthlyBudgetTotal) || 0));

    if (!name || name.length < 2) {
      throw new LocalStoreError('Họ tên phải có tối thiểu 2 ký tự.', 400);
    }
    if (!validateEmail(email)) {
      throw new LocalStoreError('Định dạng email không hợp lệ.', 400);
    }

    const users = this.getUsers();
    if (users.some((u) => u.email === email && u.id !== user.id)) {
      throw new LocalStoreError('Email này đã được tài khoản khác sử dụng.', 409);
    }

    const idx = users.findIndex((u) => u.id === user.id);
    const updatedUser: StoredUser = {
      ...user,
      name,
      email,
      monthlyBudgetTotal,
    };
    users[idx] = updatedUser;
    this.saveUsers(users);

    return {
      profile: {
        name: updatedUser.name,
        email: updatedUser.email,
        monthlyBudgetTotal: updatedUser.monthlyBudgetTotal,
      },
      user: toPublicUser(updatedUser),
    };
  }
}

function getBrowserStorage(): StorageLike {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  const fallback = new Map<string, string>();
  return {
    getItem: (key) => fallback.get(key) ?? null,
    setItem: (key, value) => {
      fallback.set(key, value);
    },
    removeItem: (key) => {
      fallback.delete(key);
    },
  };
}

export const localStore = new LocalExpenseStore(getBrowserStorage());
