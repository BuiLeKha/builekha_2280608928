import { type FormEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { AuthUser } from '../types/expense';
import { ApiError, apiFetch } from '../utils/api';
import { evaluatePasswordStrength } from '../utils/ledger';

type AuthMode = 'login' | 'register' | 'forgot' | '2fa';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const { score, checks } = evaluatePasswordStrength(password);
  const labels = ['Rất yếu', 'Yếu', 'Trung bình', 'Khá mạnh', 'Rất mạnh'];
  const barColors = [
    'bg-red-600',
    'bg-red-500',
    'bg-amber-500',
    'bg-teal-600',
    'bg-emerald-600',
  ];

  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-500">Độ mạnh mật khẩu</span>
        <span
          className={`font-semibold ${
            score >= 3 ? 'text-emerald-700' : score === 2 ? 'text-amber-700' : 'text-red-700'
          }`}
        >
          {labels[score]}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={`h-1.5 rounded-full ${
              idx < Math.max(1, score) ? barColors[score] : 'bg-slate-200'
            }`}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
        {checks.map((check) => (
          <li
            key={check.label}
            className={`flex items-center gap-1 ${
              check.ok ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <Check
              aria-hidden="true"
              className={`w-3 h-3 shrink-0 ${check.ok ? 'opacity-100' : 'opacity-30'}`}
            />
            <span>{check.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Login
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // 2FA challenge
  const [challengeToken, setChallengeToken] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // Register
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');

  // Forgot / Reset
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotId, setForgotId] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [resetConfirmPwd, setResetConfirmPwd] = useState('');
  const [devPreviewOtp, setDevPreviewOtp] = useState<string | null>(null);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setInfoMsg(null);
    setShowPassword(false);
    if (next === 'forgot') {
      setForgotStep(1);
      setDevPreviewOtp(null);
      setResetOtp('');
      setResetNewPwd('');
      setResetConfirmPwd('');
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (!loginId.trim() || !loginPassword) {
      setError('Vui lòng nhập đầy đủ email/tên đăng nhập và mật khẩu.');
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch<{
        requires2FA: boolean;
        challengeToken?: string;
        user?: AuthUser;
      }>('/api/auth/login', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          identifier: loginId.trim(),
          password: loginPassword,
          rememberMe,
        }),
      });

      if (res.requires2FA && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setTotpCode('');
        setMode('2fa');
        return;
      }

      if (res.user) {
        setLoginPassword('');
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể đăng nhập. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify2FA(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(totpCode.trim())) {
      setError('Vui lòng nhập đúng mã xác thực 6 chữ số.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/verify-2fa', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({ challengeToken, code: totpCode.trim() }),
      });
      setLoginPassword('');
      setChallengeToken('');
      setTotpCode('');
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Xác thực 2FA thất bại.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (regName.trim().length < 2) {
      setError('Vui lòng nhập họ tên tối thiểu 2 ký tự.');
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(regUsername.trim())) {
      setError('Tên đăng nhập gồm 3–32 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(regEmail.trim())) {
      setError('Định dạng email không hợp lệ.');
      return;
    }
    const strength = evaluatePasswordStrength(regPassword);
    if (!strength.valid) {
      setError('Mật khẩu chưa đạt yêu cầu bảo mật tối thiểu.');
      return;
    }
    if (regPassword !== regConfirm) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          name: regName.trim(),
          username: regUsername.trim(),
          email: regEmail.trim(),
          password: regPassword,
          confirmPassword: regConfirm,
        }),
      });
      setRegPassword('');
      setRegConfirm('');
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể đăng ký tài khoản.');
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotStep1(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (!forgotId.trim()) {
      setError('Vui lòng nhập email hoặc tên đăng nhập.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        message: string;
        previewOtp?: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({ identifier: forgotId.trim() }),
      });
      setInfoMsg(res.message);
      setDevPreviewOtp(res.previewOtp ?? null);
      setForgotStep(2);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể gửi yêu cầu lúc này.');
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotStep2(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(resetOtp.trim())) {
      setError('Mã OTP phải gồm đúng 6 chữ số.');
      return;
    }
    if (!evaluatePasswordStrength(resetNewPwd).valid) {
      setError('Mật khẩu mới chưa đủ mạnh.');
      return;
    }
    if (resetNewPwd !== resetConfirmPwd) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          identifier: forgotId.trim(),
          otp: resetOtp.trim(),
          newPassword: resetNewPwd,
          confirmPassword: resetConfirmPwd,
        }),
      });
      setMode('login');
      setLoginId(forgotId.trim());
      setLoginPassword('');
      setResetOtp('');
      setResetNewPwd('');
      setResetConfirmPwd('');
      setDevPreviewOtp(null);
      setInfoMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể đặt lại mật khẩu.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[440px]">
        {/* Brand mark */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-11 h-11 rounded-xl bg-teal-700 text-white flex items-center justify-center mb-3">
            <Wallet className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Sổ Chi Tiêu
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Quản lý chi tiêu cá nhân an toàn, tách biệt theo từng tài khoản
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-sm">
          {/* Tabs for Login / Register */}
          {(mode === 'login' || mode === 'register') && (
            <div
              role="tablist"
              aria-label="Chọn hình thức xác thực"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`min-h-[38px] text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`min-h-[38px] text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng ký
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="auth-error"
              className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800"
            >
              <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mb-4 p-3 rounded-lg bg-teal-50 border border-teal-200 flex items-start gap-2 text-xs text-teal-900"
            >
              <Check aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Email hoặc tên đăng nhập
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  placeholder="ten@example.com"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 hover:border-slate-400 rounded-lg"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="login-password"
                    className="text-xs font-medium text-slate-700"
                  >
                    Mật khẩu
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    Quên mật khẩu?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full min-h-[42px] pl-3 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 hover:border-slate-400 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-teal-700"
                />
                <span>Ghi nhớ đăng nhập an toàn (30 ngày)</span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
              </button>
            </form>
          )}

          {/* REGISTER FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} noValidate className="space-y-3.5">
              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Họ và tên
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Nguyễn Văn An"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reg-username"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Tên đăng nhập
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    autoComplete="username"
                    placeholder="nguyenvanan"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    placeholder="an@example.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Tối thiểu 8 ký tự, chữ hoa, thường, số"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full min-h-[40px] pl-3 pr-10 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordStrengthMeter password={regPassword} />
              </div>

              <div>
                <label
                  htmlFor="reg-confirm"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Xác nhận mật khẩu
                </label>
                <input
                  id="reg-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Nhập lại mật khẩu"
                  value={regConfirm}
                  onChange={(e) => setRegConfirm(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg"
                />
              </div>

              <p className="text-xs text-slate-600 bg-teal-50/70 border border-teal-200/70 rounded-lg px-3 py-2">
                Sau khi đăng ký, bạn sẽ được hướng dẫn nhập số thu nhập ban đầu và chọn các mục tiêu tiết kiệm gợi ý.
              </p>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {busy ? 'Đang tạo tài khoản...' : 'Tạo tài khoản mới'}
              </button>
            </form>
          )}

          {/* 2FA CHALLENGE */}
          {mode === '2fa' && (
            <form onSubmit={handleVerify2FA} noValidate className="space-y-4">
              <div className="flex items-center gap-2.5 text-slate-900">
                <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0" />
                <h2 className="text-base font-semibold">Xác thực 2 yếu tố (2FA)</h2>
              </div>
              <p className="text-xs text-slate-600">
                Nhập mã 6 chữ số từ ứng dụng Authenticator (Google Authenticator / Authy) để hoàn tất đăng nhập.
              </p>
              <div>
                <label htmlFor="totp-code" className="block text-xs font-medium text-slate-700 mb-1">
                  Mã OTP 6 chữ số
                </label>
                <input
                  id="totp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  placeholder="000000"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full min-h-[44px] px-3 py-2 text-center tracking-[0.4em] font-mono text-lg font-semibold text-slate-900 border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {busy ? 'Đang xác minh...' : 'Xác minh & đăng nhập'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại đăng nhập</span>
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-slate-900">
                <KeyRound className="w-5 h-5 text-teal-700 shrink-0" />
                <h2 className="text-base font-semibold">Đặt lại mật khẩu</h2>
              </div>

              {forgotStep === 1 ? (
                <form onSubmit={handleForgotStep1} noValidate className="space-y-4">
                  <p className="text-xs text-slate-600">
                    Nhập email hoặc tên đăng nhập để nhận mã OTP 6 chữ số có hiệu lực trong 10 phút.
                  </p>
                  <div>
                    <label
                      htmlFor="forgot-id"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Email hoặc tên đăng nhập
                    </label>
                    <input
                      id="forgot-id"
                      type="text"
                      placeholder="an@example.com"
                      value={forgotId}
                      onChange={(e) => setForgotId(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {busy ? 'Đang gửi...' : 'Tạo mã xác thực OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleForgotStep2} noValidate className="space-y-3.5">
                  {devPreviewOtp && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      Mã OTP đặt lại mật khẩu (tạo cục bộ trên trình duyệt):{' '}
                      <strong className="font-mono tracking-wider">{devPreviewOtp}</strong>
                    </div>
                  )}
                  <div>
                    <label
                      htmlFor="reset-otp"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Mã OTP (6 chữ số)
                    </label>
                    <input
                      id="reset-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="000000"
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="w-full min-h-[40px] px-3 py-2 font-mono tracking-[0.3em] text-center text-sm font-semibold border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reset-new-pwd"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Mật khẩu mới
                    </label>
                    <input
                      id="reset-new-pwd"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Tối thiểu 8 ký tự mạnh"
                      value={resetNewPwd}
                      onChange={(e) => setResetNewPwd(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <PasswordStrengthMeter password={resetNewPwd} />
                  </div>
                  <div>
                    <label
                      htmlFor="reset-confirm-pwd"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Xác nhận mật khẩu mới
                    </label>
                    <input
                      id="reset-confirm-pwd"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Nhập lại mật khẩu mới"
                      value={resetConfirmPwd}
                      onChange={(e) => setResetConfirmPwd(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {busy ? 'Đang cập nhật...' : 'Đặt lại mật khẩu'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại đăng nhập</span>
              </button>
            </div>
          )}
        </div>

        {/* Minimal Security Guarantee Note */}
        <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 text-center">
          <Lock aria-hidden="true" className="w-3 h-3 shrink-0" />
          <span>Mật khẩu được mã hóa · Dữ liệu lưu trực tiếp trên trình duyệt (localStorage)</span>
        </p>
      </div>
    </div>
  );
}
