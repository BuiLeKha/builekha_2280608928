import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import type { NextFunction, Request, Response } from 'express';

export const BCRYPT_ROUNDS = 12;
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 phút
export const REFRESH_TTL_DEFAULT_SECONDS = 24 * 60 * 60; // 1 ngày
export const REFRESH_TTL_REMEMBER_SECONDS = 30 * 24 * 60 * 60; // 30 ngày
export const CHALLENGE_TTL_SECONDS = 5 * 60; // 5 phút cho bước 2FA
export const OTP_TTL_SECONDS = 10 * 60; // 10 phút cho đặt lại mật khẩu
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // Khóa tạm 15 phút

export const ACCESS_COOKIE_NAME = 'sct_at';
export const REFRESH_COOKIE_NAME = 'sct_rt';

// Dùng khóa ký từ biến môi trường; nếu chưa cấu hình thì sinh khóa ngẫu nhiên an toàn khi khởi động.
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
function getSigningSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_SECRET;
}

export interface PasswordValidationResult {
  valid: boolean;
  score: number; // 0..4
  errors: string[];
}

export function validatePasswordStrength(password: string): PasswordValidationResult {
  const errors: string[] = [];
  if (typeof password !== 'string') {
    return { valid: false, score: 0, errors: ['Mật khẩu không hợp lệ.'] };
  }
  if (password.length < 8) {
    errors.push('Mật khẩu phải có tối thiểu 8 ký tự.');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Cần ít nhất 1 chữ cái thường.');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Cần ít nhất 1 chữ cái in hoa.');
  }
  if (!/[0-9]/.test(password) && !/[^A-Za-z0-9]/.test(password)) {
    errors.push('Cần ít nhất 1 chữ số hoặc ký tự đặc biệt.');
  }

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  else if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score = Math.min(3, score);

  return { valid: errors.length === 0, score: Math.min(4, score), errors };
}

export function validateEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validateUsername(username: string): boolean {
  if (typeof username !== 'string') return false;
  return /^[a-zA-Z0-9._-]{3,32}$/.test(username.trim());
}

export function sanitizeText(input: unknown, maxLength: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function validateReceiptDataUrl(dataUrl: unknown): string | null {
  if (dataUrl === undefined || dataUrl === null || dataUrl === '') return null;
  if (typeof dataUrl !== 'string') return null;
  if (dataUrl.length > 2 * 1024 * 1024) {
    throw new Error('Ảnh hóa đơn vượt quá dung lượng cho phép (tối đa 2MB).');
  }
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
    throw new Error('Định dạng ảnh hóa đơn không hợp lệ (chỉ chấp nhận PNG, JPG, WEBP).');
  }
  return dataUrl;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (typeof password !== 'string' || typeof hash !== 'string' || !hash) return false;
  return bcrypt.compare(password, hash);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateNumericOtp(digits = 6): string {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export interface AccessTokenPayload {
  sub: string; // userId
  sid: string; // sessionId
  typ: 'access';
  iat: number;
  exp: number;
}

export interface ChallengeTokenPayload {
  sub: string; // userId
  rem: boolean; // rememberMe
  typ: '2fa_challenge';
  iat: number;
  exp: number;
}

function signTokenPayload(payload: object): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(data, 'utf8')
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifySignedToken<T extends { exp: number; typ: string }>(
  token: string,
  expectedTyp: string
): T | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  if (!header || !body || !sig) return null;

  const data = `${header}.${body}`;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(data, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsedHeader = JSON.parse(base64UrlDecode(header)) as { alg?: string };
    if (parsedHeader.alg !== 'HS256') return null;
    const payload = JSON.parse(base64UrlDecode(body)) as T;
    if (payload.typ !== expectedTyp) return null;
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

export function signAccessToken(userId: string, sessionId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: AccessTokenPayload = {
    sub: userId,
    sid: sessionId,
    typ: 'access',
    iat: now,
    exp: now + ACCESS_TOKEN_TTL_SECONDS,
  };
  return signTokenPayload(payload);
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  return verifySignedToken<AccessTokenPayload>(token, 'access');
}

export function signTwoFactorChallenge(userId: string, rememberMe: boolean): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: ChallengeTokenPayload = {
    sub: userId,
    rem: rememberMe,
    typ: '2fa_challenge',
    iat: now,
    exp: now + CHALLENGE_TTL_SECONDS,
  };
  return signTokenPayload(payload);
}

export function verifyTwoFactorChallenge(token: string): ChallengeTokenPayload | null {
  return verifySignedToken<ChallengeTokenPayload>(token, '2fa_challenge');
}

// ---------- RFC 6238 TOTP (Authenticator App) ----------
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=]+/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function generateTotpCode(secretBase32: string, timestampMs = Date.now()): string {
  const stepSeconds = 30;
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const key = base32Decode(secretBase32);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  code: string,
  windowSteps = 1,
  timestampMs = Date.now()
): boolean {
  if (!secretBase32 || typeof code !== 'string') return false;
  const normalized = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;

  const targetBuf = Buffer.from(normalized, 'utf8');
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const candidate = generateTotpCode(secretBase32, timestampMs + delta * 30_000);
    const candidateBuf = Buffer.from(candidate, 'utf8');
    if (
      candidateBuf.length === targetBuf.length &&
      crypto.timingSafeEqual(candidateBuf, targetBuf)
    ) {
      return true;
    }
  }
  return false;
}

export async function buildTotpSetupPayload(email: string, secretBase32: string) {
  const issuer = 'So Chi Tieu';
  const label = encodeURIComponent(`${issuer}:${email}`);
  const otpauthUrl = `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(
    issuer
  )}&algorithm=SHA1&digits=6&period=30`;
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });
  return { secret: secretBase32, otpauthUrl, qrDataUrl };
}

// ---------- Cookies ----------
export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return req.secure || proto === 'https';
}

function formatCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  https: boolean
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setAuthCookies(
  req: Request,
  res: Response,
  accessToken: string,
  refreshToken: string,
  refreshMaxAgeSeconds: number
): void {
  const https = isHttpsRequest(req);
  res.append(
    'Set-Cookie',
    formatCookie(ACCESS_COOKIE_NAME, accessToken, ACCESS_TOKEN_TTL_SECONDS, https)
  );
  res.append(
    'Set-Cookie',
    formatCookie(REFRESH_COOKIE_NAME, refreshToken, refreshMaxAgeSeconds, https)
  );
}

export function clearAuthCookies(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  res.append('Set-Cookie', formatCookie(ACCESS_COOKIE_NAME, '', 0, https));
  res.append('Set-Cookie', formatCookie(REFRESH_COOKIE_NAME, '', 0, https));
}

// ---------- In-memory Rate Limiter ----------
interface RateBucket {
  count: number;
  resetAt: number;
}

export class SlidingRateLimiter {
  private buckets = new Map<string, RateBucket>();

  consume(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    // Dọn rác định kỳ
    if (this.buckets.size > 5000) {
      for (const [k, b] of this.buckets.entries()) {
        if (b.resetAt <= now) this.buckets.delete(k);
      }
    }
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

export function getClientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return String(raw).slice(0, 64);
}

// ---------- Security Headers & CSRF Guard ----------
export function securityHeadersMiddleware(isProd: boolean) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Ép buộc HTTPS khi chạy sau proxy ở môi trường production
    if (isProd) {
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const host = req.headers.host || '';
      const isLocalhost = host.startsWith('localhost') || host.startsWith('127.0.0.1');
      if (forwardedProto === 'http' && !isLocalhost) {
        res.redirect(308, `https://${host}${req.originalUrl}`);
        return;
      }
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    // CSP thân thiện với Vite dev và font Google Fonts, đồng thời cho phép AI Studio iframe
    const scriptSrc = isProd
      ? "'self'"
      : "'self' 'unsafe-inline' 'unsafe-eval'";
    const csp = [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      "connect-src 'self' ws: wss:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self' https://*.google.com https://*.run.app https://aistudio.google.com",
    ].join('; ');
    res.setHeader('Content-Security-Policy', csp);

    // X-Frame-Options chỉ đặt SAMEORIGIN ở production ngoài iframe hoặc bỏ qua khi frame-ancestors kiểm soát
    if (!isProd) {
      res.removeHeader('X-Frame-Options');
    }
    next();
  };
}

export function csrfProtectionMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  // Yêu cầu header tùy chỉnh chống form-POST cross-site
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith !== 'fetch') {
    res.status(403).json({ error: 'Yêu cầu bị từ chối do thiếu xác thực nguồn gốc (CSRF).' });
    return;
  }

  // Nếu có Origin header, đối chiếu với Host / X-Forwarded-Host
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost = String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const requestHost = String(req.headers.host || '').trim().toLowerCase();
      if (originHost !== forwardedHost && originHost !== requestHost) {
        res.status(403).json({ error: 'Nguồn gửi yêu cầu không hợp lệ (CSRF).' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Origin header không hợp lệ.' });
      return;
    }
  }

  next();
}
