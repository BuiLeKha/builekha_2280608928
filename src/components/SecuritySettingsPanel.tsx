import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  KeyRound,
  LogOut,
  Monitor,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type { AuthUser, SessionInfo, TwoFactorSetup } from '../types/expense';
import { ApiError, apiFetch } from '../utils/api';
import { evaluatePasswordStrength } from '../utils/ledger';
import { PasswordStrengthMeter } from './AuthScreen';

interface SecuritySettingsPanelProps {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
}

function summarizeDevice(userAgent: string): { label: string; mobile: boolean } {
  const ua = userAgent.toLowerCase();
  const mobile = /iphone|android|mobile|ipad/.test(ua);
  let browser = 'Trình duyệt web';
  if (ua.includes('edg/')) browser = 'Microsoft Edge';
  else if (ua.includes('chrome/')) browser = 'Google Chrome';
  else if (ua.includes('firefox/')) browser = 'Mozilla Firefox';
  else if (ua.includes('safari/')) browser = 'Safari';

  let os = '';
  if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os')) os = 'macOS';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS';
  else if (ua.includes('linux')) os = 'Linux';

  return { label: os ? `${browser} · ${os}` : browser, mobile };
}

function formatTimeVi(ms: number): string {
  try {
    return new Date(ms).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function SecuritySettingsPanel({
  user,
  onUserUpdated,
  onLogout,
}: SecuritySettingsPanelProps) {
  // Change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdBusy, setPwdBusy] = useState(false);

  // 2FA
  const [setupData, setSetupData] = useState<TwoFactorSetup | null>(null);
  const [enableCode, setEnableCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [tfaError, setTfaError] = useState<string | null>(null);
  const [tfaMsg, setTfaMsg] = useState<string | null>(null);
  const [tfaBusy, setTfaBusy] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsMsg, setSessionsMsg] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await apiFetch<{ sessions: SessionInfo[] }>('/api/auth/sessions');
      setSessions(res.sessions);
    } catch {
      // Bỏ qua lỗi tạm thời
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwdMsg(null);
    setPwdError(null);
    if (!currentPassword) {
      setPwdError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (!evaluatePasswordStrength(newPassword).valid) {
      setPwdError('Mật khẩu mới chưa đạt yêu cầu bảo mật.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Mật khẩu mới xác nhận không khớp.');
      return;
    }

    setPwdBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg(res.message);
      loadSessions();
    } catch (err) {
      setPwdError(err instanceof ApiError ? err.message : 'Không thể đổi mật khẩu.');
    } finally {
      setPwdBusy(false);
    }
  }

  async function handleStart2FASetup() {
    setTfaError(null);
    setTfaMsg(null);
    setTfaBusy(true);
    try {
      const data = await apiFetch<TwoFactorSetup>('/api/auth/2fa/setup', { method: 'POST' });
      setSetupData(data);
      setEnableCode('');
    } catch (err) {
      setTfaError(err instanceof ApiError ? err.message : 'Không thể khởi tạo 2FA.');
    } finally {
      setTfaBusy(false);
    }
  }

  async function handleEnable2FA(e: FormEvent) {
    e.preventDefault();
    setTfaError(null);
    setTfaMsg(null);
    if (!/^\d{6}$/.test(enableCode.trim())) {
      setTfaError('Mã xác thực gồm đúng 6 chữ số.');
      return;
    }
    setTfaBusy(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: enableCode.trim() }),
      });
      onUserUpdated(res.user);
      setSetupData(null);
      setEnableCode('');
      setTfaMsg('Đã bật xác thực 2 yếu tố (2FA) cho tài khoản.');
    } catch (err) {
      setTfaError(err instanceof ApiError ? err.message : 'Không thể bật 2FA.');
    } finally {
      setTfaBusy(false);
    }
  }

  async function handleDisable2FA(e: FormEvent) {
    e.preventDefault();
    setTfaError(null);
    setTfaMsg(null);
    setTfaBusy(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disablePassword, code: disableCode.trim() }),
      });
      onUserUpdated(res.user);
      setShowDisableForm(false);
      setDisablePassword('');
      setDisableCode('');
      setTfaMsg('Đã tắt xác thực 2 yếu tố.');
    } catch (err) {
      setTfaError(err instanceof ApiError ? err.message : 'Không thể tắt 2FA.');
    } finally {
      setTfaBusy(false);
    }
  }

  async function handleRevokeSession(sessionId: string) {
    setSessionsMsg(null);
    try {
      const res = await apiFetch<{ revokedCurrent: boolean }>(
        `/api/auth/sessions/${encodeURIComponent(sessionId)}`,
        { method: 'DELETE' }
      );
      if (res.revokedCurrent) {
        onLogout();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSessionsMsg('Đã thu hồi phiên đăng nhập đã chọn.');
    } catch (err) {
      setSessionsMsg(err instanceof ApiError ? err.message : 'Không thể thu hồi phiên.');
    }
  }

  async function handleRevokeOthers() {
    setSessionsMsg(null);
    try {
      const res = await apiFetch<{ revokedCount: number }>(
        '/api/auth/sessions/revoke-others',
        { method: 'POST' }
      );
      await loadSessions();
      setSessionsMsg(
        res.revokedCount > 0
          ? `Đã đăng xuất ${res.revokedCount} thiết bị khác.`
          : 'Không có thiết bị nào khác đang đăng nhập.'
      );
    } catch (err) {
      setSessionsMsg(err instanceof ApiError ? err.message : 'Không thể thao tác lúc này.');
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. Đổi mật khẩu */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <KeyRound aria-hidden="true" className="w-4 h-4 text-teal-700" />
          <h2 className="text-base font-semibold text-slate-900">Đổi mật khẩu</h2>
        </div>

        <form onSubmit={handleChangePassword} noValidate className="space-y-3.5 max-w-md">
          <div>
            <label htmlFor="sec-cur-pwd" className="block text-xs font-medium text-slate-700 mb-1">
              Mật khẩu hiện tại
            </label>
            <input
              id="sec-cur-pwd"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="sec-new-pwd" className="block text-xs font-medium text-slate-700 mb-1">
              Mật khẩu mới
            </label>
            <input
              id="sec-new-pwd"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
            <PasswordStrengthMeter password={newPassword} />
          </div>
          <div>
            <label htmlFor="sec-cfm-pwd" className="block text-xs font-medium text-slate-700 mb-1">
              Xác nhận mật khẩu mới
            </label>
            <input
              id="sec-cfm-pwd"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {pwdError && (
            <p role="alert" className="text-xs font-medium text-red-700 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{pwdError}</span>
            </p>
          )}
          {pwdMsg && (
            <p role="status" className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{pwdMsg}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={pwdBusy}
            className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {pwdBusy ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
          </button>
        </form>
      </div>

      {/* 2. Xác thực 2 yếu tố (2FA / TOTP) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck aria-hidden="true" className="w-4 h-4 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Xác thực 2 yếu tố (2FA / Authenticator)
            </h2>
          </div>
          <span
            className={`text-xs font-semibold ${
              user.totpEnabled ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            {user.totpEnabled ? 'Đang bật' : 'Chưa bật'}
          </span>
        </div>

        <p className="text-sm text-slate-600">
          Bảo vệ thêm một lớp bằng mã OTP 6 chữ số thay đổi mỗi 30 giây từ Google Authenticator hoặc Authy.
        </p>

        {tfaError && (
          <p role="alert" className="text-xs font-medium text-red-700 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{tfaError}</span>
          </p>
        )}
        {tfaMsg && (
          <p role="status" className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{tfaMsg}</span>
          </p>
        )}

        {!user.totpEnabled && !setupData && (
          <button
            type="button"
            disabled={tfaBusy}
            onClick={handleStart2FASetup}
            className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {tfaBusy ? 'Đang tạo mã QR...' : 'Thiết lập xác thực 2 yếu tố'}
          </button>
        )}

        {!user.totpEnabled && setupData && (
          <form onSubmit={handleEnable2FA} className="space-y-4 pt-2 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <img
                src={setupData.qrDataUrl}
                alt="Mã QR thiết lập ứng dụng Authenticator"
                className="w-40 h-40 rounded-xl border border-slate-200 bg-white p-1.5 shrink-0"
              />
              <div className="space-y-2 text-xs text-slate-600 min-w-0">
                <p className="font-medium text-slate-900">
                  Bước 1: Quét mã QR bằng ứng dụng Authenticator
                </p>
                <p>Hoặc nhập thủ công khóa bí mật sau:</p>
                <code className="block px-3 py-2 bg-slate-100 rounded-lg font-mono text-xs text-slate-900 break-all select-all">
                  {setupData.secret}
                </code>
                <p className="pt-1 font-medium text-slate-900">
                  Bước 2: Nhập mã 6 chữ số để xác nhận bật 2FA
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    value={enableCode}
                    onChange={(e) => setEnableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-32 min-h-[38px] px-3 py-1.5 font-mono text-center tracking-[0.2em] text-sm font-semibold border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={tfaBusy}
                    className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    Kích hoạt 2FA
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupData(null)}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {user.totpEnabled && !showDisableForm && (
          <button
            type="button"
            onClick={() => setShowDisableForm(true)}
            className="min-h-[38px] px-4 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
          >
            Tắt xác thực 2 yếu tố
          </button>
        )}

        {user.totpEnabled && showDisableForm && (
          <form onSubmit={handleDisable2FA} className="space-y-3 pt-2 border-t border-slate-100 max-w-sm">
            <div>
              <label htmlFor="disable-2fa-pwd" className="block text-xs font-medium text-slate-700 mb-1">
                Mật khẩu hiện tại
              </label>
              <input
                id="disable-2fa-pwd"
                type="password"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="disable-2fa-otp" className="block text-xs font-medium text-slate-700 mb-1">
                Mã OTP 6 chữ số
              </label>
              <input
                id="disable-2fa-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full min-h-[38px] px-3 py-1.5 font-mono text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={tfaBusy}
                className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
              >
                Xác nhận tắt
              </button>
              <button
                type="button"
                onClick={() => setShowDisableForm(false)}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 3. Phiên đăng nhập & thiết bị đang hoạt động */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Phiên đăng nhập đang hoạt động
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Theo dõi và thu hồi quyền truy cập trên các thiết bị lạ bất kỳ lúc nào.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRevokeOthers}
              className="min-h-[34px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Đăng xuất thiết bị khác
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>

        {sessionsMsg && (
          <div className="px-6 py-2.5 bg-teal-50 border-b border-teal-100 text-xs font-medium text-teal-900">
            {sessionsMsg}
          </div>
        )}

        {sessionsLoading ? (
          <p className="px-6 py-6 text-xs text-slate-500">Đang tải danh sách thiết bị...</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sessions.map((ses) => {
              const info = summarizeDevice(ses.userAgent);
              const Icon = info.mobile ? Smartphone : Monitor;
              return (
                <li
                  key={ses.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {info.label}
                        {ses.isCurrent && (
                          <span className="ml-2 text-xs font-semibold text-teal-700">
                            · Thiết bị hiện tại
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5 truncate">
                        IP {ses.ip} · Hoạt động {formatTimeVi(ses.lastUsedAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(ses.id)}
                    aria-label={ses.isCurrent ? 'Đăng xuất thiết bị hiện tại' : 'Thu hồi phiên đăng nhập'}
                    className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">
                      {ses.isCurrent ? 'Đăng xuất' : 'Thu hồi'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
