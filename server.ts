import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDatabase,
  getGoalWithDailyStats,
  getUserBankAccount,
  getUserWorkspace,
  getVietnamTodayISO,
  newId,
  seedDefaultCategories,
  seedSampleWorkspaceForUser,
  type DbResetOtp,
  type DbSession,
  type DbUser,
} from './server/db.ts';
import {
  ACCESS_COOKIE_NAME,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  OTP_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REFRESH_TTL_DEFAULT_SECONDS,
  REFRESH_TTL_REMEMBER_SECONDS,
  SlidingRateLimiter,
  buildTotpSetupPayload,
  clearAuthCookies,
  csrfProtectionMiddleware,
  generateNumericOtp,
  generateOpaqueToken,
  generateTotpSecret,
  getClientIp,
  hashPassword,
  parseCookies,
  sanitizeText,
  securityHeadersMiddleware,
  setAuthCookies,
  sha256Hex,
  signAccessToken,
  signTwoFactorChallenge,
  validateEmail,
  validatePasswordStrength,
  validateReceiptDataUrl,
  validateUsername,
  verifyAccessToken,
  verifyPassword,
  verifyTotpCode,
  verifyTwoFactorChallenge,
} from './server/security.ts';

interface AuthedRequest extends Request {
  auth?: {
    userId: string;
    sessionId: string;
  };
}

const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);
const db = createDatabase();

const authIpLimiter = new SlidingRateLimiter();
const authAccountLimiter = new SlidingRateLimiter();
const forgotLimiter = new SlidingRateLimiter();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(securityHeadersMiddleware(isProd));
app.use(express.json({ limit: '3mb' }));
app.use('/api', csrfProtectionMiddleware);

// Tránh cache API response nhạy cảm
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

function toPublicUser(user: DbUser) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    monthlyBudgetTotal: user.monthly_budget_total,
    totpEnabled: Boolean(user.totp_enabled),
    onboardingCompleted: Boolean(user.onboarding_completed),
    createdAt: user.created_at,
  };
}

function issueSessionAndCookies(
  req: Request,
  res: Response,
  userId: string,
  rememberMe: boolean
): string {
  const sessionId = newId('ses');
  const refreshToken = generateOpaqueToken(32);
  const refreshHash = sha256Hex(refreshToken);
  const now = Date.now();
  const ttlSec = rememberMe ? REFRESH_TTL_REMEMBER_SECONDS : REFRESH_TTL_DEFAULT_SECONDS;
  const expiresAt = now + ttlSec * 1000;
  const userAgent = sanitizeText(req.headers['user-agent'] || 'Trình duyệt không xác định', 240);
  const ip = getClientIp(req);

  db.prepare(
    `INSERT INTO sessions (
      id, user_id, refresh_token_hash, user_agent, ip, remember_me, expires_at, revoked_at, created_at, last_used_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
  ).run(sessionId, userId, refreshHash, userAgent, ip, rememberMe ? 1 : 0, expiresAt, now, now);

  const accessToken = signAccessToken(userId, sessionId);
  setAuthCookies(req, res, accessToken, refreshToken, ttlSec);
  return sessionId;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const accessToken = cookies[ACCESS_COOKIE_NAME];
  if (!accessToken) {
    res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
    return;
  }

  const payload = verifyAccessToken(accessToken);
  if (!payload) {
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  const session = db
    .prepare('SELECT id, user_id, revoked_at, expires_at FROM sessions WHERE id = ? AND user_id = ?')
    .get(payload.sid, payload.sub) as Pick<DbSession, 'id' | 'user_id' | 'revoked_at' | 'expires_at'> | undefined;

  if (!session || session.revoked_at !== null || session.expires_at <= Date.now()) {
    clearAuthCookies(req, res);
    res.status(401).json({ error: 'Phiên đăng nhập không còn hiệu lực.' });
    return;
  }

  req.auth = { userId: payload.sub, sessionId: payload.sid };
  next();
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

function normalizeBankHolder(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 80);
}

function formatServerVND(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} đ`;
}

function parseBankAccountPayload(body: Record<string, unknown> | undefined) {
  const bankCode = sanitizeText(body?.bankCode, 20).toUpperCase();
  const bankName = sanitizeText(body?.bankName, 80);
  const accountNumber = String(body?.accountNumber ?? '').replace(/\s+/g, '');
  const accountHolder = normalizeBankHolder(body?.accountHolder);

  if (!bankName) {
    return { error: 'Vui lòng chọn ngân hàng nhận tiền.' };
  }
  if (!/^\d{6,20}$/.test(accountNumber)) {
    return { error: 'Số tài khoản chỉ gồm chữ số (6–20 số).' };
  }
  if (accountHolder.length < 2) {
    return { error: 'Vui lòng nhập tên chủ tài khoản hợp lệ.' };
  }
  return {
    bankCode: bankCode || bankName.slice(0, 10).toUpperCase(),
    bankName,
    accountNumber,
    accountHolder,
  };
}

// ======================================================
// AUTH ROUTES
// ======================================================

app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const ip = getClientIp(req);
    const ipCheck = authIpLimiter.consume(`reg:${ip}`, 15, 15 * 60 * 1000);
    if (!ipCheck.allowed) {
      res.status(429).json({
        error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${ipCheck.retryAfterSec} giây.`,
      });
      return;
    }

    const name = sanitizeText(req.body?.name, 80);
    const username = sanitizeText(req.body?.username, 32).toLowerCase();
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Vui lòng nhập họ tên hợp lệ (tối thiểu 2 ký tự).' });
      return;
    }
    if (!validateUsername(username)) {
      res.status(400).json({
        error: 'Tên đăng nhập gồm 3–32 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.',
      });
      return;
    }
    if (!validateEmail(email)) {
      res.status(400).json({ error: 'Định dạng email không hợp lệ.' });
      return;
    }
    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.errors[0], details: pwdCheck.errors });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Mật khẩu xác nhận không khớp.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ? OR username = ?')
      .get(email, username);
    if (existing) {
      res.status(409).json({
        error: 'Email hoặc tên đăng nhập này đã được sử dụng. Vui lòng chọn thông tin khác.',
      });
      return;
    }

    const passwordHash = await hashPassword(password);
    const userId = newId('usr');
    const now = Date.now();

    db.prepare(
      `INSERT INTO users (
        id, username, email, name, password_hash, monthly_budget_total,
        totp_secret, totp_pending_secret, totp_enabled, onboarding_completed, failed_attempts, locked_until, created_at
      ) VALUES (?, ?, ?, ?, ?, 0, NULL, NULL, 0, 0, 0, NULL, ?)`
    ).run(userId, username, email, name, passwordHash, now);

    // Tài khoản mới luôn bắt đầu trống để buộc nhập thu nhập & chọn mục tiêu hướng dẫn ban đầu
    seedDefaultCategories(db, userId);

    issueSessionAndCookies(req, res, userId, true);
    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as DbUser;
    res.status(201).json({ user: toPublicUser(created) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Không thể tạo tài khoản lúc này. Vui lòng thử lại sau.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const ip = getClientIp(req);
    const identifier = sanitizeText(req.body?.identifier, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    const ipCheck = authIpLimiter.consume(`login_ip:${ip}`, 30, 15 * 60 * 1000);
    if (!ipCheck.allowed) {
      res.status(429).json({
        error: `Quá nhiều yêu cầu đăng nhập. Vui lòng thử lại sau ${ipCheck.retryAfterSec} giây.`,
      });
      return;
    }

    if (!identifier || !password) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tài khoản và mật khẩu.' });
      return;
    }

    const acctCheck = authAccountLimiter.consume(`login_acct:${identifier}`, 10, 15 * 60 * 1000);
    if (!acctCheck.allowed) {
      res.status(429).json({
        error: 'Tài khoản tạm thời bị giới hạn đăng nhập. Vui lòng thử lại sau ít phút.',
      });
      return;
    }

    const user = db
      .prepare('SELECT * FROM users WHERE email = ? OR username = ?')
      .get(identifier, identifier) as DbUser | undefined;

    const genericError = 'Thông tin đăng nhập không chính xác. Vui lòng kiểm tra lại.';

    if (!user) {
      // Giữ thời gian phản hồi tương đương để không lộ sự tồn tại tài khoản
      await hashPassword('dummy-constant-time-check-!A1');
      res.status(401).json({ error: genericError });
      return;
    }

    const now = Date.now();
    if (user.locked_until && user.locked_until > now) {
      const waitMinutes = Math.max(1, Math.ceil((user.locked_until - now) / 60000));
      res.status(423).json({
        error: `Tài khoản tạm khóa bảo vệ sau nhiều lần đăng nhập sai. Vui lòng thử lại sau ${waitMinutes} phút.`,
      });
      return;
    }

    const match = await verifyPassword(password, user.password_hash);
    if (!match) {
      const nextAttempts = (user.locked_until && user.locked_until <= now ? 0 : user.failed_attempts) + 1;
      if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        db.prepare('UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?').run(
          now + LOCKOUT_DURATION_MS,
          user.id
        );
        res.status(423).json({
          error:
            'Tài khoản đã tạm khóa 15 phút sau 5 lần đăng nhập sai liên tiếp để bảo vệ an toàn.',
        });
        return;
      }
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = NULL WHERE id = ?').run(
        nextAttempts,
        user.id
      );
      res.status(401).json({ error: genericError });
      return;
    }

    // Đặt lại đếm sai
    db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(
      user.id
    );
    authAccountLimiter.reset(`login_acct:${identifier}`);

    if (user.totp_enabled && user.totp_secret) {
      const challengeToken = signTwoFactorChallenge(user.id, rememberMe);
      res.json({ requires2FA: true, challengeToken });
      return;
    }

    issueSessionAndCookies(req, res, user.id, rememberMe);
    res.json({ requires2FA: false, user: toPublicUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Không thể đăng nhập lúc này. Vui lòng thử lại sau.' });
  }
});

app.post('/api/auth/verify-2fa', (req: Request, res: Response) => {
  const ip = getClientIp(req);
  const check = authIpLimiter.consume(`2fa:${ip}`, 20, 10 * 60 * 1000);
  if (!check.allowed) {
    res.status(429).json({ error: 'Bạn thử mã xác thực quá nhiều lần. Vui lòng đợi ít phút.' });
    return;
  }

  const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

  const payload = verifyTwoFactorChallenge(challengeToken);
  if (!payload) {
    res.status(401).json({ error: 'Phiên xác thực 2FA đã hết hạn. Vui lòng đăng nhập lại.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as DbUser | undefined;
  if (!user || !user.totp_enabled || !user.totp_secret) {
    res.status(401).json({ error: 'Yêu cầu xác thực không hợp lệ.' });
    return;
  }

  if (!verifyTotpCode(user.totp_secret, code, 1)) {
    res.status(401).json({ error: 'Mã OTP 6 chữ số không đúng hoặc đã hết hạn.' });
    return;
  }

  issueSessionAndCookies(req, res, user.id, payload.rem);
  res.json({ user: toPublicUser(user) });
});

app.post('/api/auth/refresh', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const refreshToken = cookies[REFRESH_COOKIE_NAME];
  if (!refreshToken) {
    clearAuthCookies(req, res);
    res.status(401).json({ error: 'Chưa có phiên đăng nhập.' });
    return;
  }

  const tokenHash = sha256Hex(refreshToken);
  const session = db
    .prepare('SELECT * FROM sessions WHERE refresh_token_hash = ?')
    .get(tokenHash) as DbSession | undefined;

  if (!session) {
    clearAuthCookies(req, res);
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    return;
  }

  const now = Date.now();
  // Phát hiện tái sử dụng refresh token đã thu hồi -> thu hồi toàn bộ phiên của người dùng
  if (session.revoked_at !== null) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
      now,
      session.user_id
    );
    clearAuthCookies(req, res);
    res.status(401).json({
      error: 'Phát hiện phiên cũ bị sử dụng lại. Toàn bộ phiên đã được đăng xuất để bảo vệ tài khoản.',
    });
    return;
  }

  if (session.expires_at <= now) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(now, session.id);
    clearAuthCookies(req, res);
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }

  // Xoay vòng Refresh Token nguyên tử
  const newRefreshToken = generateOpaqueToken(32);
  const newRefreshHash = sha256Hex(newRefreshToken);
  const ttlSec = session.remember_me ? REFRESH_TTL_REMEMBER_SECONDS : REFRESH_TTL_DEFAULT_SECONDS;
  const newExpiresAt = now + ttlSec * 1000;
  const newSessionId = newId('ses');
  const userAgent = sanitizeText(req.headers['user-agent'] || session.user_agent, 240);
  const ip = getClientIp(req);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE sessions SET revoked_at = ?, last_used_at = ? WHERE id = ?').run(
      now,
      now,
      session.id
    );
    db.prepare(
      `INSERT INTO sessions (
        id, user_id, refresh_token_hash, user_agent, ip, remember_me, expires_at, revoked_at, created_at, last_used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    ).run(newSessionId, session.user_id, newRefreshHash, userAgent, ip, session.remember_me, newExpiresAt, now, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Refresh rotation error:', err);
    res.status(500).json({ error: 'Không thể làm mới phiên.' });
    return;
  }

  const accessToken = signAccessToken(session.user_id, newSessionId);
  setAuthCookies(req, res, accessToken, newRefreshToken, ttlSec);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id) as unknown as DbUser;
  res.json({ user: toPublicUser(user) });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const refreshToken = cookies[REFRESH_COOKIE_NAME];
  if (refreshToken) {
    const hash = sha256Hex(refreshToken);
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE refresh_token_hash = ? AND revoked_at IS NULL').run(
      Date.now(),
      hash
    );
  }
  const accessToken = cookies[ACCESS_COOKIE_NAME];
  if (accessToken) {
    const payload = verifyAccessToken(accessToken);
    if (payload) {
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?').run(
        Date.now(),
        payload.sid,
        payload.sub
      );
    }
  }
  clearAuthCookies(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  try {
    const ip = getClientIp(req);
    const ipCheck = forgotLimiter.consume(`forgot:${ip}`, 10, 15 * 60 * 1000);
    if (!ipCheck.allowed) {
      res.status(429).json({
        error: `Bạn gửi yêu cầu quá nhiều lần. Vui lòng thử lại sau ${ipCheck.retryAfterSec} giây.`,
      });
      return;
    }

    const identifier = sanitizeText(req.body?.identifier, 160).toLowerCase();
    if (!identifier) {
      res.status(400).json({ error: 'Vui lòng nhập email hoặc tên đăng nhập.' });
      return;
    }

    const user = db
      .prepare('SELECT id, email FROM users WHERE email = ? OR username = ?')
      .get(identifier, identifier) as Pick<DbUser, 'id' | 'email'> | undefined;

    const genericMsg =
      'Nếu tài khoản tồn tại, mã OTP đặt lại mật khẩu có hiệu lực trong 10 phút đã được tạo.';

    if (!user) {
      res.json({ message: genericMsg });
      return;
    }

    const otp = generateNumericOtp(6);
    const otpHash = sha256Hex(`${user.id}:${otp}`);
    const now = Date.now();
    const expiresAt = now + OTP_TTL_SECONDS * 1000;

    // Vô hiệu hóa các mã OTP cũ chưa dùng
    db.prepare(
      'UPDATE password_reset_otps SET used_at = ? WHERE user_id = ? AND used_at IS NULL'
    ).run(now, user.id);

    db.prepare(
      `INSERT INTO password_reset_otps (id, user_id, otp_hash, expires_at, used_at, attempts, created_at)
       VALUES (?, ?, ?, ?, NULL, 0, ?)`
    ).run(newId('otp'), user.id, otpHash, expiresAt, now);

    // Do môi trường chạy thử không gắn SMTP server ngoài, trả thêm previewOtp ở chế độ dev để kiểm thử luồng
    if (!isProd) {
      res.json({ message: genericMsg, previewOtp: otp, expiresInMinutes: 10 });
      return;
    }
    res.json({ message: genericMsg, expiresInMinutes: 10 });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Không thể xử lý yêu cầu lúc này.' });
  }
});

app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
  try {
    const ip = getClientIp(req);
    const ipCheck = forgotLimiter.consume(`reset:${ip}`, 15, 15 * 60 * 1000);
    if (!ipCheck.allowed) {
      res.status(429).json({
        error: `Bạn thử đặt lại mật khẩu quá nhiều lần. Vui lòng đợi ${ipCheck.retryAfterSec} giây.`,
      });
      return;
    }

    const identifier = sanitizeText(req.body?.identifier, 160).toLowerCase();
    const otp = sanitizeText(req.body?.otp, 12);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!identifier || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Mã OTP 6 chữ số hoặc tài khoản không hợp lệ.' });
      return;
    }

    const pwdCheck = validatePasswordStrength(newPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.errors[0], details: pwdCheck.errors });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Mật khẩu xác nhận không khớp.' });
      return;
    }

    const user = db
      .prepare('SELECT id FROM users WHERE email = ? OR username = ?')
      .get(identifier, identifier) as Pick<DbUser, 'id'> | undefined;

    const genericFail = 'Mã OTP không đúng hoặc đã hết hạn.';
    if (!user) {
      res.status(400).json({ error: genericFail });
      return;
    }

    const otpRow = db
      .prepare(
        `SELECT * FROM password_reset_otps
         WHERE user_id = ? AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(user.id) as DbResetOtp | undefined;

    const now = Date.now();
    if (!otpRow || otpRow.expires_at <= now || otpRow.attempts >= 5) {
      res.status(400).json({ error: genericFail });
      return;
    }

    const providedHash = sha256Hex(`${user.id}:${otp}`);
    if (providedHash !== otpRow.otp_hash) {
      db.prepare('UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = ?').run(
        otpRow.id
      );
      res.status(400).json({ error: genericFail });
      return;
    }

    const newHash = await hashPassword(newPassword);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE password_reset_otps SET used_at = ? WHERE id = ?').run(now, otpRow.id);
      db.prepare(
        'UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?'
      ).run(newHash, user.id);
      // Thu hồi toàn bộ phiên cũ khi đổi/đặt lại mật khẩu
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
        now,
        user.id
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    clearAuthCookies(req, res);
    res.json({ ok: true, message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Không thể đặt lại mật khẩu lúc này.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as
    | DbUser
    | undefined;
  if (!user) {
    clearAuthCookies(req, res);
    res.status(401).json({ error: 'Tài khoản không tồn tại.' });
    return;
  }
  res.json({ user: toPublicUser(user), currentSessionId: req.auth!.sessionId });
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as
      | DbUser
      | undefined;
    if (!user) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }

    const ok = await verifyPassword(currentPassword, user.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }

    const pwdCheck = validatePasswordStrength(newPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.errors[0], details: pwdCheck.errors });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Mật khẩu mới xác nhận không khớp.' });
      return;
    }
    if (newPassword === currentPassword) {
      res.status(400).json({ error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
      return;
    }

    const nextHash = await hashPassword(newPassword);
    const now = Date.now();
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, user.id);
    // Thu hồi mọi phiên khác trên thiết bị khác
    db.prepare(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL'
    ).run(now, user.id, req.auth!.sessionId);

    res.json({ ok: true, message: 'Đổi mật khẩu thành công. Các thiết bị khác đã được đăng xuất.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Không thể đổi mật khẩu.' });
  }
});

// ---- 2FA / TOTP ----
app.post('/api/auth/2fa/setup', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as
      | DbUser
      | undefined;
    if (!user) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET totp_pending_secret = ? WHERE id = ?').run(secret, user.id);
    const payload = await buildTotpSetupPayload(user.email, secret);
    res.json(payload);
  } catch (err) {
    console.error('2FA setup error:', err);
    res.status(500).json({ error: 'Không thể tạo khóa 2FA.' });
  }
});

app.post('/api/auth/2fa/enable', requireAuth, (req: AuthedRequest, res: Response) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as
    | DbUser
    | undefined;
  if (!user || !user.totp_pending_secret) {
    res.status(400).json({ error: 'Bạn chưa khởi tạo thiết lập 2FA.' });
    return;
  }
  if (!verifyTotpCode(user.totp_pending_secret, code, 1)) {
    res.status(400).json({ error: 'Mã xác thực 6 chữ số không chính xác.' });
    return;
  }
  db.prepare(
    'UPDATE users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled = 1 WHERE id = ?'
  ).run(user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUser;
  res.json({ ok: true, user: toPublicUser(updated) });
});

app.post('/api/auth/2fa/disable', requireAuth, async (req: AuthedRequest, res: Response) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as
    | DbUser
    | undefined;
  if (!user) {
    res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    return;
  }
  const pwdOk = await verifyPassword(password, user.password_hash);
  if (!pwdOk) {
    res.status(401).json({ error: 'Mật khẩu xác nhận không chính xác.' });
    return;
  }
  if (user.totp_enabled && user.totp_secret && !verifyTotpCode(user.totp_secret, code, 1)) {
    res.status(400).json({ error: 'Mã OTP 6 chữ số không đúng.' });
    return;
  }
  db.prepare(
    'UPDATE users SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled = 0 WHERE id = ?'
  ).run(user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUser;
  res.json({ ok: true, user: toPublicUser(updated) });
});

// ---- Sessions Management ----
app.get('/api/auth/sessions', requireAuth, (req: AuthedRequest, res: Response) => {
  const now = Date.now();
  const rows = db
    .prepare(
      `SELECT id, user_agent AS userAgent, ip, remember_me AS rememberMe,
              expires_at AS expiresAt, created_at AS createdAt, last_used_at AS lastUsedAt
       FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY last_used_at DESC`
    )
    .all(req.auth!.userId, now) as Array<Record<string, unknown>>;

  const sessions = rows.map((row) => ({
    ...row,
    rememberMe: Boolean(row.rememberMe),
    isCurrent: row.id === req.auth!.sessionId,
  }));
  res.json({ sessions });
});

app.delete('/api/auth/sessions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const sessionId = sanitizeText(req.params.id, 100);
  const result = db
    .prepare(
      'UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL'
    )
    .run(Date.now(), sessionId, req.auth!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Không tìm thấy phiên đăng nhập thuộc tài khoản của bạn.' });
    return;
  }
  if (sessionId === req.auth!.sessionId) {
    clearAuthCookies(req, res);
  }
  res.json({ ok: true, revokedCurrent: sessionId === req.auth!.sessionId });
});

app.post('/api/auth/sessions/revoke-others', requireAuth, (req: AuthedRequest, res: Response) => {
  const result = db
    .prepare(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL'
    )
    .run(Date.now(), req.auth!.userId, req.auth!.sessionId);
  res.json({ ok: true, revokedCount: Number(result.changes) });
});

// ======================================================
// PROTECTED WORKSPACE ROUTES (STRICT user_id IDOR CHECKS)
// ======================================================

app.get('/api/workspace', requireAuth, (req: AuthedRequest, res: Response) => {
  const workspace = getUserWorkspace(db, req.auth!.userId);
  if (!workspace) {
    res.status(404).json({ error: 'Không tìm thấy dữ liệu người dùng.' });
    return;
  }
  res.json(workspace);
});

app.post('/api/workspace/reset-sample', requireAuth, (req: AuthedRequest, res: Response) => {
  seedSampleWorkspaceForUser(db, req.auth!.userId);
  db.prepare('UPDATE users SET onboarding_completed = 1 WHERE id = ?').run(req.auth!.userId);
  res.json(getUserWorkspace(db, req.auth!.userId));
});

app.post('/api/onboarding/complete', requireAuth, (req: AuthedRequest, res: Response) => {
  const monthlyIncome = Math.round(Number(req.body?.monthlyIncome));
  const incomeTitle = sanitizeText(req.body?.incomeTitle, 100) || 'Lương tháng này';
  const rawBudget = req.body?.monthlyBudgetTotal;
  const monthlyBudgetTotal =
    rawBudget !== undefined && Number.isFinite(Number(rawBudget)) && Number(rawBudget) >= 0
      ? Math.round(Number(rawBudget))
      : Math.round(monthlyIncome * 0.6);
  const rawGoals = Array.isArray(req.body?.goals) ? req.body.goals : [];
  const todayIso = isValidIsoDate(req.body?.date) ? req.body.date : getVietnamTodayISO();

  if (!Number.isFinite(monthlyIncome) || monthlyIncome <= 0 || monthlyIncome > 100_000_000_000) {
    res.status(400).json({ error: 'Vui lòng nhập số thu nhập hợp lệ (lớn hơn 0 đ).' });
    return;
  }
  if (monthlyBudgetTotal > 100_000_000_000) {
    res.status(400).json({ error: 'Hạn mức ngân sách không hợp lệ.' });
    return;
  }

  const sanitizedGoals: Array<{
    name: string;
    targetAmount: number;
    deadline: string;
    note: string | null;
    dailySplitEnabled: boolean;
  }> = [];

  for (const g of rawGoals.slice(0, 10)) {
    const name = sanitizeText(g?.name, 100);
    const targetAmount = Math.round(Number(g?.targetAmount));
    const deadline = isValidIsoDate(g?.deadline) ? g.deadline : '2027-06-30';
    const note = sanitizeText(g?.note, 240) || null;
    const dailySplitEnabled = Boolean(g?.dailySplitEnabled);
    if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0 || targetAmount > 100_000_000_000) {
      continue;
    }
    sanitizedGoals.push({ name, targetAmount, deadline, note, dailySplitEnabled });
  }

  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    seedDefaultCategories(db, req.auth!.userId);

    db.prepare(
      'UPDATE users SET monthly_budget_total = ?, onboarding_completed = 1 WHERE id = ?'
    ).run(monthlyBudgetTotal, req.auth!.userId);

    db.prepare(
      `INSERT INTO transactions (
         id, user_id, title, amount, type, category, date, note, receipt_name, receipt_data_url, created_at
       ) VALUES (?, ?, ?, ?, 'income', 'Lương', ?, 'Thu nhập khởi tạo ban đầu', NULL, NULL, ?)`
    ).run(newId('tx'), req.auth!.userId, incomeTitle, monthlyIncome, todayIso, now);

    const insertGoal = db.prepare(
      `INSERT INTO goals (
         id, user_id, name, target_amount, current_amount, deadline, note, daily_split_enabled, created_at
       ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`
    );
    for (let i = 0; i < sanitizedGoals.length; i += 1) {
      const g = sanitizedGoals[i];
      insertGoal.run(
        newId('goal'),
        req.auth!.userId,
        g.name,
        g.targetAmount,
        g.deadline,
        g.note,
        g.dailySplitEnabled ? 1 : 0,
        now + i
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Onboarding complete error:', err);
    res.status(500).json({ error: 'Không thể lưu thiết lập ban đầu. Vui lòng thử lại.' });
    return;
  }

  res.json(getUserWorkspace(db, req.auth!.userId, todayIso));
});

// Transactions
app.post('/api/transactions', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const title = sanitizeText(req.body?.title, 120);
    const amount = Number(req.body?.amount);
    const type = req.body?.type;
    const category = sanitizeText(req.body?.category, 60);
    const date = req.body?.date;
    const note = sanitizeText(req.body?.note, 500) || null;
    const receiptName = sanitizeText(req.body?.receiptName, 160) || null;
    const receiptDataUrl = validateReceiptDataUrl(req.body?.receiptDataUrl);

    if (!title) {
      res.status(400).json({ error: 'Vui lòng nhập tên khoản tiền.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
      res.status(400).json({ error: 'Số tiền phải lớn hơn 0.' });
      return;
    }
    if (type !== 'income' && type !== 'expense') {
      res.status(400).json({ error: 'Loại giao dịch chỉ hỗ trợ Thu nhập hoặc Chi tiêu.' });
      return;
    }
    if (!category) {
      res.status(400).json({ error: 'Vui lòng chọn danh mục.' });
      return;
    }
    if (!isValidIsoDate(date)) {
      res.status(400).json({ error: 'Ngày giao dịch không hợp lệ.' });
      return;
    }

    const id = newId('tx');
    const createdAt = Date.now();
    const roundedAmount = Math.round(amount);

    db.prepare(
      `INSERT INTO transactions (
        id, user_id, title, amount, type, category, date, note, receipt_name, receipt_data_url, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.auth!.userId,
      title,
      roundedAmount,
      type,
      category,
      date,
      note,
      receiptName,
      receiptDataUrl,
      createdAt
    );

    res.status(201).json({
      transaction: {
        id,
        title,
        amount: roundedAmount,
        type,
        category,
        date,
        note: note || undefined,
        receiptName: receiptName || undefined,
        receiptDataUrl: receiptDataUrl || undefined,
        createdAt,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ.' });
  }
});

app.put('/api/transactions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  try {
    const id = sanitizeText(req.params.id, 100);
    const existing = db
      .prepare('SELECT id, created_at FROM transactions WHERE id = ? AND user_id = ?')
      .get(id, req.auth!.userId) as { id: string; created_at: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy giao dịch.' });
      return;
    }

    const title = sanitizeText(req.body?.title, 120);
    const amount = Number(req.body?.amount);
    const type = req.body?.type;
    const category = sanitizeText(req.body?.category, 60);
    const date = req.body?.date;
    const note = sanitizeText(req.body?.note, 500) || null;
    const receiptName = sanitizeText(req.body?.receiptName, 160) || null;
    const receiptDataUrl = validateReceiptDataUrl(req.body?.receiptDataUrl);

    if (!title || !Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
      res.status(400).json({ error: 'Thông tin tên hoặc số tiền không hợp lệ.' });
      return;
    }
    if (type !== 'income' && type !== 'expense') {
      res.status(400).json({ error: 'Loại giao dịch không hợp lệ.' });
      return;
    }
    if (!category || !isValidIsoDate(date)) {
      res.status(400).json({ error: 'Danh mục hoặc ngày giao dịch không hợp lệ.' });
      return;
    }

    const roundedAmount = Math.round(amount);
    db.prepare(
      `UPDATE transactions
       SET title = ?, amount = ?, type = ?, category = ?, date = ?, note = ?,
           receipt_name = ?, receipt_data_url = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      title,
      roundedAmount,
      type,
      category,
      date,
      note,
      receiptName,
      receiptDataUrl,
      id,
      req.auth!.userId
    );

    res.json({
      transaction: {
        id,
        title,
        amount: roundedAmount,
        type,
        category,
        date,
        note: note || undefined,
        receiptName: receiptName || undefined,
        receiptDataUrl: receiptDataUrl || undefined,
        createdAt: existing.created_at,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Dữ liệu không hợp lệ.' });
  }
});

app.delete('/api/transactions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const result = db
    .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
    .run(id, req.auth!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Không tìm thấy giao dịch.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/transactions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const row = db
    .prepare(
      `SELECT id, title, amount, type, category, date, note, receipt_name AS receiptName,
              receipt_data_url AS receiptDataUrl, created_at AS createdAt
       FROM transactions WHERE id = ? AND user_id = ?`
    )
    .get(id, req.auth!.userId);
  if (!row) {
    res.status(404).json({ error: 'Không tìm thấy giao dịch.' });
    return;
  }
  res.json({ transaction: row });
});

// Categories
app.post('/api/categories', requireAuth, (req: AuthedRequest, res: Response) => {
  const name = sanitizeText(req.body?.name, 50);
  const type = req.body?.type;
  const color = isValidHexColor(req.body?.color) ? req.body.color : '#64748b';
  const budget = type === 'expense' ? Math.max(0, Math.round(Number(req.body?.budget) || 0)) : 0;

  if (!name) {
    res.status(400).json({ error: 'Vui lòng nhập tên danh mục.' });
    return;
  }
  if (type !== 'income' && type !== 'expense') {
    res.status(400).json({ error: 'Loại danh mục không hợp lệ.' });
    return;
  }

  const dup = db
    .prepare('SELECT id FROM categories WHERE user_id = ? AND lower(name) = lower(?) AND type = ?')
    .get(req.auth!.userId, name, type);
  if (dup) {
    res.status(409).json({ error: 'Danh mục này đã tồn tại.' });
    return;
  }

  const id = newId('cat');
  db.prepare(
    'INSERT INTO categories (id, user_id, name, type, color, budget, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, req.auth!.userId, name, type, color, budget, Date.now());
  res.status(201).json({ category: { id, name, type, color, budget } });
});

app.patch('/api/categories/:id/budget', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const budget = Math.round(Number(req.body?.budget));
  if (!Number.isFinite(budget) || budget < 0 || budget > 100_000_000_000) {
    res.status(400).json({ error: 'Hạn mức ngân sách không hợp lệ.' });
    return;
  }
  const result = db
    .prepare('UPDATE categories SET budget = ? WHERE id = ? AND user_id = ?')
    .run(budget, id, req.auth!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Không tìm thấy danh mục.' });
    return;
  }
  res.json({ ok: true, id, budget });
});

app.delete('/api/categories/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const result = db
    .prepare('DELETE FROM categories WHERE id = ? AND user_id = ?')
    .run(id, req.auth!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Không tìm thấy danh mục.' });
    return;
  }
  res.json({ ok: true });
});

// Goals
app.post('/api/goals', requireAuth, (req: AuthedRequest, res: Response) => {
  const name = sanitizeText(req.body?.name, 100);
  const targetAmount = Math.round(Number(req.body?.targetAmount));
  const currentAmount = Math.max(0, Math.round(Number(req.body?.currentAmount) || 0));
  const deadline = isValidIsoDate(req.body?.deadline) ? req.body.deadline : '2027-06-30';
  const note = sanitizeText(req.body?.note, 240) || null;
  const dailySplitEnabled = Boolean(req.body?.dailySplitEnabled);

  if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
    res.status(400).json({ error: 'Vui lòng nhập tên mục tiêu và số tiền đích hợp lệ.' });
    return;
  }

  const id = newId('goal');
  db.prepare(
    `INSERT INTO goals (
       id, user_id, name, target_amount, current_amount, deadline, note, daily_split_enabled, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.auth!.userId,
    name,
    targetAmount,
    currentAmount,
    deadline,
    note,
    dailySplitEnabled ? 1 : 0,
    Date.now()
  );

  res.status(201).json({
    goal: {
      id,
      name,
      targetAmount,
      currentAmount,
      deadline,
      note: note || undefined,
      dailySplitEnabled,
      contributedToday: 0,
      lastContributionDate: undefined,
    },
  });
});

app.patch('/api/goals/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const existing = db
    .prepare(
      `SELECT id, name, target_amount, current_amount, deadline, note, daily_split_enabled
       FROM goals WHERE id = ? AND user_id = ?`
    )
    .get(id, req.auth!.userId) as
    | {
        id: string;
        name: string;
        target_amount: number;
        current_amount: number;
        deadline: string;
        note: string | null;
        daily_split_enabled: number;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Không tìm thấy mục tiêu tiết kiệm.' });
    return;
  }

  const name =
    req.body?.name !== undefined ? sanitizeText(req.body.name, 100) : existing.name;
  const targetAmount =
    req.body?.targetAmount !== undefined
      ? Math.round(Number(req.body.targetAmount))
      : existing.target_amount;
  const currentAmount =
    req.body?.currentAmount !== undefined
      ? Math.max(0, Math.round(Number(req.body.currentAmount)))
      : existing.current_amount;
  const deadline =
    req.body?.deadline !== undefined
      ? isValidIsoDate(req.body.deadline)
        ? req.body.deadline
        : existing.deadline
      : existing.deadline;
  const note =
    req.body?.note !== undefined
      ? sanitizeText(req.body.note, 240) || null
      : existing.note;
  const dailySplitEnabled =
    req.body?.dailySplitEnabled !== undefined
      ? Boolean(req.body.dailySplitEnabled)
      : Boolean(existing.daily_split_enabled);

  if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
    res.status(400).json({ error: 'Tên mục tiêu hoặc số tiền đích không hợp lệ.' });
    return;
  }
  if (!Number.isFinite(currentAmount) || currentAmount < 0) {
    res.status(400).json({ error: 'Số tiền đã tích lũy không hợp lệ.' });
    return;
  }

  db.prepare(
    `UPDATE goals
     SET name = ?, target_amount = ?, current_amount = ?, deadline = ?, note = ?, daily_split_enabled = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    name,
    targetAmount,
    currentAmount,
    deadline,
    note,
    dailySplitEnabled ? 1 : 0,
    id,
    req.auth!.userId
  );

  const updated = getGoalWithDailyStats(db, req.auth!.userId, id, getVietnamTodayISO());
  res.json({ ok: true, goal: updated });
});

app.post('/api/goals/:id/contribute', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const amount = Math.round(Number(req.body?.amount));
  const todayIso = isValidIsoDate(req.body?.date) ? req.body.date : getVietnamTodayISO();
  const isDailyQuick = Boolean(req.body?.isDailyQuick);

  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
    res.status(400).json({ error: 'Số tiền đóng góp phải lớn hơn 0.' });
    return;
  }
  const goal = db
    .prepare('SELECT id, name, current_amount, target_amount FROM goals WHERE id = ? AND user_id = ?')
    .get(id, req.auth!.userId) as
    | { id: string; name: string; current_amount: number; target_amount: number }
    | undefined;
  if (!goal) {
    res.status(404).json({ error: 'Không tìm thấy mục tiêu tiết kiệm.' });
    return;
  }

  const nextAmount = goal.current_amount + amount;
  const contribId = newId('gc');
  const txId = newId('tx');
  const now = Date.now();
  const txTitle = `Góp tiết kiệm: ${goal.name}`.slice(0, 120);
  const txNote = isDailyQuick
    ? 'Góp quỹ tiết kiệm theo ngày'
    : 'Đóng góp vào mục tiêu tiết kiệm';

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE goals SET current_amount = ? WHERE id = ? AND user_id = ?').run(
      nextAmount,
      id,
      req.auth!.userId
    );
    db.prepare(
      `INSERT INTO goal_contributions (id, user_id, goal_id, amount, date, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(contribId, req.auth!.userId, id, amount, todayIso, now);
    db.prepare(
      `INSERT OR IGNORE INTO categories (id, user_id, name, type, color, budget, created_at)
       VALUES (?, ?, 'Tiết kiệm', 'expense', '#007766', 0, ?)`
    ).run(newId('cat'), req.auth!.userId, now);
    db.prepare(
      `INSERT INTO transactions (
         id, user_id, title, amount, type, category, date, note, receipt_name, receipt_data_url, created_at
       ) VALUES (?, ?, ?, ?, 'expense', 'Tiết kiệm', ?, ?, NULL, NULL, ?)`
    ).run(txId, req.auth!.userId, txTitle, amount, todayIso, txNote, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Goal contribute error:', err);
    res.status(500).json({ error: 'Không thể ghi nhận đóng góp mục tiêu.' });
    return;
  }

  const updatedGoal = getGoalWithDailyStats(db, req.auth!.userId, id, todayIso);
  res.json({
    ok: true,
    id,
    currentAmount: nextAmount,
    goal: updatedGoal,
    transaction: {
      id: txId,
      title: txTitle,
      amount,
      type: 'expense',
      category: 'Tiết kiệm',
      date: todayIso,
      note: txNote,
      createdAt: now,
    },
  });
});

app.delete('/api/goals/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const result = db
    .prepare('DELETE FROM goals WHERE id = ? AND user_id = ?')
    .run(id, req.auth!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Không tìm thấy mục tiêu tiết kiệm.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/goals/:id/withdraw', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const amount = Math.round(Number(req.body?.amount));
  const reason = sanitizeText(req.body?.reason, 200);
  const todayIso = isValidIsoDate(req.body?.date) ? req.body.date : getVietnamTodayISO();
  const saveBankAccount = Boolean(req.body?.saveBankAccount);

  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
    res.status(400).json({ error: 'Số tiền muốn rút phải lớn hơn 0 đ.' });
    return;
  }

  const goal = db
    .prepare('SELECT id, name, current_amount, target_amount FROM goals WHERE id = ? AND user_id = ?')
    .get(id, req.auth!.userId) as
    | { id: string; name: string; current_amount: number; target_amount: number }
    | undefined;

  if (!goal) {
    res.status(404).json({ error: 'Không tìm thấy mục tiêu tiết kiệm.' });
    return;
  }
  if (amount > goal.current_amount) {
    res.status(400).json({
      error: `Số tiền rút vượt quá số dư hiện có (${formatServerVND(goal.current_amount)}).`,
    });
    return;
  }

  let bankInfo: {
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  } | null = null;

  if (req.body?.bankAccount && typeof req.body.bankAccount === 'object') {
    const parsed = parseBankAccountPayload(req.body.bankAccount as Record<string, unknown>);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    bankInfo = parsed;
  } else {
    const existingBank = getUserBankAccount(db, req.auth!.userId);
    if (existingBank) {
      bankInfo = {
        bankCode: existingBank.bankCode,
        bankName: existingBank.bankName,
        accountNumber: existingBank.accountNumber,
        accountHolder: existingBank.accountHolder,
      };
    }
  }

  if (!bankInfo) {
    res.status(400).json({ error: 'Vui lòng liên kết hoặc nhập thông tin tài khoản ngân hàng nhận tiền.' });
    return;
  }

  const nextAmount = goal.current_amount - amount;
  const txId = newId('tx');
  const now = Date.now();
  const txTitle = `Rút quỹ: ${goal.name}`.slice(0, 120);
  const txNote = `Chuyển về ${bankInfo.bankName} - STK ${bankInfo.accountNumber} (${bankInfo.accountHolder})${
    reason ? ` · Lý do: ${reason}` : ''
  }`.slice(0, 480);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE goals SET current_amount = ? WHERE id = ? AND user_id = ?').run(
      nextAmount,
      id,
      req.auth!.userId
    );

    if (saveBankAccount) {
      db.prepare(
        `INSERT INTO bank_accounts (user_id, bank_code, bank_name, account_number, account_holder, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           bank_code = excluded.bank_code,
           bank_name = excluded.bank_name,
           account_number = excluded.account_number,
           account_holder = excluded.account_holder,
           updated_at = excluded.updated_at`
      ).run(
        req.auth!.userId,
        bankInfo.bankCode,
        bankInfo.bankName,
        bankInfo.accountNumber,
        bankInfo.accountHolder,
        now
      );
    }

    db.prepare(
      `INSERT OR IGNORE INTO categories (id, user_id, name, type, color, budget, created_at)
       VALUES (?, ?, 'Tiết kiệm', 'income', '#007766', 0, ?)`
    ).run(newId('cat'), req.auth!.userId, now);

    db.prepare(
      `INSERT INTO transactions (
         id, user_id, title, amount, type, category, date, note, receipt_name, receipt_data_url, created_at
       ) VALUES (?, ?, ?, ?, 'income', 'Tiết kiệm', ?, ?, NULL, NULL, ?)`
    ).run(txId, req.auth!.userId, txTitle, amount, todayIso, txNote, now);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Goal withdraw error:', err);
    res.status(500).json({ error: 'Không thể xử lý lệnh rút tiền lúc này.' });
    return;
  }

  const updatedGoal = getGoalWithDailyStats(db, req.auth!.userId, id, todayIso);
  const latestBank = getUserBankAccount(db, req.auth!.userId);
  res.json({
    ok: true,
    goal: updatedGoal,
    bankAccount: latestBank,
    message: `Đã xử lý lệnh rút ${formatServerVND(amount)} về tài khoản ${bankInfo.bankName} - ${bankInfo.accountNumber}`,
    transaction: {
      id: txId,
      title: txTitle,
      amount,
      type: 'income',
      category: 'Tiết kiệm',
      date: todayIso,
      note: txNote,
      createdAt: now,
    },
  });
});

// Bank Account
app.get('/api/bank-account', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ bankAccount: getUserBankAccount(db, req.auth!.userId) });
});

app.put('/api/bank-account', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = parseBankAccountPayload(req.body as Record<string, unknown> | undefined);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const now = Date.now();
  db.prepare(
    `INSERT INTO bank_accounts (user_id, bank_code, bank_name, account_number, account_holder, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       bank_code = excluded.bank_code,
       bank_name = excluded.bank_name,
       account_number = excluded.account_number,
       account_holder = excluded.account_holder,
       updated_at = excluded.updated_at`
  ).run(
    req.auth!.userId,
    parsed.bankCode,
    parsed.bankName,
    parsed.accountNumber,
    parsed.accountHolder,
    now
  );

  res.json({ bankAccount: getUserBankAccount(db, req.auth!.userId) });
});

app.delete('/api/bank-account', requireAuth, (req: AuthedRequest, res: Response) => {
  db.prepare('DELETE FROM bank_accounts WHERE user_id = ?').run(req.auth!.userId);
  res.json({ ok: true });
});

// Bills
app.post('/api/bills/:id/pay', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = sanitizeText(req.params.id, 100);
  const bill = db
    .prepare('SELECT * FROM bills WHERE id = ? AND user_id = ?')
    .get(id, req.auth!.userId) as
    | { id: string; title: string; amount: number; category: string; paid: number }
    | undefined;

  if (!bill) {
    res.status(404).json({ error: 'Không tìm thấy hóa đơn.' });
    return;
  }
  if (bill.paid) {
    res.status(409).json({ error: 'Hóa đơn này đã được thanh toán.' });
    return;
  }

  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(today.getDate()).padStart(2, '0')}`;
  const txId = newId('tx');
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE bills SET paid = 1 WHERE id = ? AND user_id = ?').run(
      bill.id,
      req.auth!.userId
    );
    db.prepare(
      `INSERT INTO transactions (
        id, user_id, title, amount, type, category, date, note, receipt_name, receipt_data_url, created_at
      ) VALUES (?, ?, ?, ?, 'expense', ?, ?, 'Thanh toán từ nhắc nhở hóa đơn', NULL, NULL, ?)`
    ).run(txId, req.auth!.userId, bill.title, bill.amount, bill.category, dateStr, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Pay bill error:', err);
    res.status(500).json({ error: 'Không thể thanh toán hóa đơn.' });
    return;
  }

  res.json({
    ok: true,
    billId: bill.id,
    transaction: {
      id: txId,
      title: bill.title,
      amount: bill.amount,
      type: 'expense',
      category: bill.category,
      date: dateStr,
      note: 'Thanh toán từ nhắc nhở hóa đơn',
      createdAt: now,
    },
  });
});

// Profile
app.put('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const name = sanitizeText(req.body?.name, 80);
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const monthlyBudgetTotal = Math.max(0, Math.round(Number(req.body?.monthlyBudgetTotal) || 0));

  if (!name || name.length < 2) {
    res.status(400).json({ error: 'Họ tên phải có tối thiểu 2 ký tự.' });
    return;
  }
  if (!validateEmail(email)) {
    res.status(400).json({ error: 'Định dạng email không hợp lệ.' });
    return;
  }

  const clash = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(email, req.auth!.userId);
  if (clash) {
    res.status(409).json({ error: 'Email này đã được tài khoản khác sử dụng.' });
    return;
  }

  db.prepare(
    'UPDATE users SET name = ?, email = ?, monthly_budget_total = ? WHERE id = ?'
  ).run(name, email, monthlyBudgetTotal, req.auth!.userId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as unknown as DbUser;
  res.json({
    profile: { name: updated.name, email: updated.email, monthlyBudgetTotal: updated.monthly_budget_total },
    user: toPublicUser(updated),
  });
});

// ======================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC FILES
// ======================================================

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
