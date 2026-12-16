import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  LogOut,
  PieChart,
  PiggyBank,
  PlusCircle,
  Target,
  Wallet,
} from 'lucide-react';
import type {
  AppState,
  AuthUser,
  SuggestedGoalItem,
} from '../types/expense';
import { ApiError, apiFetch } from '../utils/api';
import {
  buildSuggestedGoals,
  calculateDailySavingsPlan,
  formatDisplayDate,
  formatVND,
  getTodayISO,
} from '../utils/ledger';

interface OnboardingWizardProps {
  user: AuthUser;
  onComplete: (workspace: AppState & { user: AuthUser }) => void;
  onLogout: () => void;
}

const INCOME_PRESETS = [
  { label: '8 triệu', value: 8_000_000 },
  { label: '12 triệu', value: 12_000_000 },
  { label: '15 triệu', value: 15_000_000 },
  { label: '20 triệu', value: 20_000_000 },
  { label: '30 triệu', value: 30_000_000 },
];

export function OnboardingWizard({
  user,
  onComplete,
  onLogout,
}: OnboardingWizardProps) {
  const todayIso = useMemo(() => getTodayISO(), []);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Thu nhập ban đầu (bắt buộc)
  const [incomeRaw, setIncomeRaw] = useState('');
  const [incomeTitle, setIncomeTitle] = useState('Lương tháng này');
  const [budgetRaw, setBudgetRaw] = useState('');
  const [budgetTouched, setBudgetTouched] = useState(false);

  // Step 2: Mục tiêu đề xuất dựa trên thu nhập
  const [goals, setGoals] = useState<SuggestedGoalItem[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const numericIncome = Number(incomeRaw);
  const hasValidIncome = Number.isFinite(numericIncome) && numericIncome > 0;
  const numericBudget = budgetRaw.trim()
    ? Number(budgetRaw)
    : hasValidIncome
      ? Math.round(numericIncome * 0.6)
      : 0;

  function applyIncomePreset(value: number) {
    setIncomeRaw(String(value));
    if (!budgetTouched) {
      setBudgetRaw(String(Math.round(value * 0.6)));
    }
    setError(null);
  }

  function handleNextFromStep1() {
    const val = Number(incomeRaw);
    if (!incomeRaw.trim() || !Number.isFinite(val) || val <= 0) {
      setError('Vui lòng nhập số thu nhập hàng tháng lớn hơn 0 đ để tiếp tục.');
      return;
    }
    if (val > 100_000_000_000) {
      setError('Số thu nhập quá lớn. Vui lòng kiểm tra lại số chữ số.');
      return;
    }
    const cleanIncome = Math.round(val);
    if (!budgetTouched || !budgetRaw.trim()) {
      setBudgetRaw(String(Math.round(cleanIncome * 0.6)));
    }
    setGoals(buildSuggestedGoals(cleanIncome, todayIso));
    setError(null);
    setStep(2);
  }

  function toggleGoalSelected(key: string) {
    setGoals((prev) =>
      prev.map((g) => (g.key === key ? { ...g, selected: !g.selected } : g))
    );
  }

  function toggleGoalDailySplit(key: string) {
    setGoals((prev) =>
      prev.map((g) =>
        g.key === key ? { ...g, dailySplitEnabled: !g.dailySplitEnabled } : g
      )
    );
  }

  function updateGoalTarget(key: string, value: string) {
    const num = Math.max(0, Math.round(Number(value) || 0));
    setGoals((prev) =>
      prev.map((g) => (g.key === key ? { ...g, targetAmount: num } : g))
    );
  }

  const selectedGoals = goals.filter((g) => g.selected && g.targetAmount > 0);
  const totalDailyEstimate = selectedGoals.reduce((sum, g) => {
    if (!g.dailySplitEnabled) return sum;
    const plan = calculateDailySavingsPlan(
      {
        targetAmount: g.targetAmount,
        currentAmount: 0,
        deadline: g.deadline,
        contributedToday: 0,
      },
      todayIso
    );
    return sum + plan.dailyAmount;
  }, 0);

  async function handleFinish() {
    setError(null);
    const val = Math.round(Number(incomeRaw));
    if (!Number.isFinite(val) || val <= 0) {
      setStep(1);
      setError('Vui lòng nhập số thu nhập hàng tháng lớn hơn 0 đ.');
      return;
    }

    setBusy(true);
    try {
      const budgetVal =
        budgetRaw.trim() && Number.isFinite(Number(budgetRaw)) && Number(budgetRaw) >= 0
          ? Math.round(Number(budgetRaw))
          : Math.round(val * 0.6);

      const ws = await apiFetch<AppState & { user: AuthUser }>(
        '/api/onboarding/complete',
        {
          method: 'POST',
          body: JSON.stringify({
            monthlyIncome: val,
            incomeTitle: incomeTitle.trim() || 'Lương tháng này',
            monthlyBudgetTotal: budgetVal,
            date: todayIso,
            goals: selectedGoals.map((g) => ({
              name: g.name,
              targetAmount: g.targetAmount,
              deadline: g.deadline,
              note: g.note,
              dailySplitEnabled: g.dailySplitEnabled,
            })),
          }),
        }
      );
      onComplete(ws);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Không thể lưu thiết lập ban đầu. Vui lòng thử lại.'
      );
    } finally {
      setBusy(false);
    }
  }

  const stepsMeta = [
    { id: 1 as const, label: 'Thu nhập' },
    { id: 2 as const, label: 'Mục tiêu' },
    { id: 3 as const, label: 'Hướng dẫn' },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[640px]">
        {/* Header brand + logout */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#007766] text-white flex items-center justify-center shrink-0">
              <Wallet aria-hidden="true" className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-tight">Sổ Chi Tiêu</p>
              <p className="text-[11px] text-slate-500">Thiết lập tài khoản mới</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>

        {/* Stepper */}
        <ol className="flex items-center gap-2 mb-5">
          {stepsMeta.map((item, index) => {
            const active = step === item.id;
            const done = step > item.id;
            return (
              <li key={item.id} className="flex items-center flex-1 last:flex-none gap-2">
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold tabular-nums transition-colors ${
                      done
                        ? 'bg-emerald-600 text-white'
                        : active
                          ? 'bg-[#007766] text-white'
                          : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {done ? <Check aria-hidden="true" className="w-3.5 h-3.5" /> : item.id}
                  </span>
                  <span
                    className={`text-xs font-medium whitespace-nowrap ${
                      active || done ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                {index < stepsMeta.length - 1 && (
                  <div
                    className={`h-[2px] flex-1 rounded-full ${
                      done ? 'bg-emerald-500' : 'bg-slate-200'
                    }`}
                  />
                )}
              </li>
            );
          })}
        </ol>

        {/* Main Card */}
        <div
          data-testid="onboarding-wizard"
          className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-sm space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800"
            >
              <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: NHẬP THU NHẬP BAN ĐẦU */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Chào mừng, {user.name}!
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Hãy nhập số thu nhập ban đầu của bạn để Sổ Chi Tiêu tính số dư và đề xuất mục tiêu tiết kiệm phù hợp nhất.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="onboarding-income"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Số thu nhập hàng tháng (VNĐ) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="onboarding-income"
                    type="number"
                    min="1"
                    step="100000"
                    autoFocus
                    placeholder="Ví dụ: 15000000"
                    value={incomeRaw}
                    onChange={(e) => {
                      const val = e.target.value;
                      setIncomeRaw(val);
                      if (!budgetTouched && Number.isFinite(Number(val)) && Number(val) > 0) {
                        setBudgetRaw(String(Math.round(Number(val) * 0.6)));
                      }
                      if (error) setError(null);
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 text-base font-semibold tabular-nums text-slate-900 bg-white border border-slate-300 focus:border-[#007766] focus:ring-2 focus:ring-[#007766]/20 rounded-xl outline-none"
                  />
                  {hasValidIncome && (
                    <p className="text-xs font-medium text-[#007766] tabular-nums mt-1.5">
                      Số tiền đã nhập: {formatVND(numericIncome)}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 mt-2.5">
                    {INCOME_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => applyIncomePreset(preset.value)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          numericIncome === preset.value
                            ? 'bg-teal-50 border-[#007766] text-[#007766]'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="onboarding-income-title"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Tên khoản thu nhập
                    </label>
                    <input
                      id="onboarding-income-title"
                      type="text"
                      placeholder="Lương tháng này"
                      value={incomeTitle}
                      onChange={(e) => setIncomeTitle(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="onboarding-budget"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Hạn mức chi tiêu tháng (đề xuất 60%)
                    </label>
                    <input
                      id="onboarding-budget"
                      type="number"
                      min="0"
                      step="100000"
                      placeholder={hasValidIncome ? String(Math.round(numericIncome * 0.6)) : '9000000'}
                      value={budgetRaw}
                      onChange={(e) => {
                        setBudgetTouched(true);
                        setBudgetRaw(e.target.value);
                      }}
                      className="w-full min-h-[40px] px-3 py-2 text-sm tabular-nums text-slate-900 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={handleNextFromStep1}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 text-sm font-semibold text-white bg-[#007766] hover:bg-[#006354] rounded-xl cursor-pointer transition-colors"
                >
                  <span>Xem mục tiêu đề xuất</span>
                  <ArrowRight aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: ĐỀ XUẤT MỤC TIÊU TIẾT KIỆM */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007766] mb-1">
                  <Target aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Gợi ý dựa trên thu nhập {formatVND(numericIncome)}</span>
                </div>
                <h1 className="text-xl font-bold text-slate-900">
                  Chọn mục tiêu tiết kiệm khởi đầu
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Tích chọn các mục tiêu phù hợp với bạn. Bạn có thể chỉnh số tiền đích hoặc bật/tắt chia nhỏ góp mỗi ngày.
                </p>
              </div>

              <ul className="space-y-3">
                {goals.map((goal) => {
                  const plan = calculateDailySavingsPlan(
                    {
                      targetAmount: goal.targetAmount,
                      currentAmount: 0,
                      deadline: goal.deadline,
                      contributedToday: 0,
                    },
                    todayIso
                  );
                  return (
                    <li
                      key={goal.key}
                      className={`rounded-xl border p-4 transition-colors ${
                        goal.selected
                          ? 'bg-teal-50/40 border-[#007766]/50'
                          : 'bg-slate-50/50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          id={`suggest-${goal.key}`}
                          type="checkbox"
                          checked={goal.selected}
                          onChange={() => toggleGoalSelected(goal.key)}
                          className="w-4 h-4 mt-1 rounded border-slate-300 accent-[#007766] cursor-pointer"
                        />
                        <div className="flex-1 min-w-0 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <label htmlFor={`suggest-${goal.key}`} className="cursor-pointer">
                              <span className="block text-sm font-semibold text-slate-900">
                                {goal.name}
                              </span>
                              <span className="block text-xs text-slate-500 mt-0.5">
                                {goal.note} · Hạn {formatDisplayDate(goal.deadline)}
                              </span>
                            </label>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <label htmlFor={`target-${goal.key}`} className="sr-only">
                                Số tiền mục tiêu cho {goal.name}
                              </label>
                              <input
                                id={`target-${goal.key}`}
                                type="number"
                                min="100000"
                                step="500000"
                                value={goal.targetAmount || ''}
                                onChange={(e) => updateGoalTarget(goal.key, e.target.value)}
                                className="w-32 min-h-[32px] px-2.5 py-1 text-xs font-semibold tabular-nums text-right bg-white border border-slate-300 rounded-lg"
                              />
                              <span className="text-xs text-slate-500">đ</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#007766] tabular-nums">
                              <CalendarClock aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                              {goal.dailySplitEnabled && plan.dailyAmount > 0
                                ? `Góp mỗi ngày: ~${formatVND(plan.dailyAmount)} / ngày (Còn ${plan.daysRemaining} ngày)`
                                : 'Chưa bật chia nhỏ góp theo ngày'}
                            </span>

                            <button
                              type="button"
                              onClick={() => toggleGoalDailySplit(goal.key)}
                              className="text-xs font-medium text-slate-600 hover:text-[#007766] cursor-pointer"
                            >
                              {goal.dailySplitEnabled ? 'Tắt góp theo ngày' : 'Bật góp theo ngày'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <span className="text-slate-600">
                  Đã chọn <strong className="text-slate-900">{selectedGoals.length}</strong> mục tiêu khởi đầu
                </span>
                <span className="font-semibold text-[#007766] tabular-nums">
                  {totalDailyEstimate > 0
                    ? `Tổng góp dự kiến: ~${formatVND(totalDailyEstimate)} / ngày`
                    : 'Bạn có thể tạo mục tiêu sau trong trang Mục tiêu'}
                </span>
              </div>

              <div className="pt-1 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer"
                >
                  <ArrowLeft aria-hidden="true" className="w-4 h-4" />
                  <span>Quay lại</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 text-sm font-semibold text-white bg-[#007766] hover:bg-[#006354] rounded-xl cursor-pointer transition-colors"
                >
                  <span>Xem hướng dẫn sử dụng</span>
                  <ArrowRight aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: HƯỚNG DẪN NHANH CHO NGƯỜI MỚI */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Hướng dẫn nhanh cho người mới
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Chỉ với 3 bước đơn giản mỗi ngày, bạn sẽ kiểm soát rõ thu chi và tiến gần tới mục tiêu tài chính.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 text-[#007766] flex items-center justify-center">
                    <PlusCircle aria-hidden="true" className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    1. Ghi thu chi hàng ngày
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Thêm nhanh khoản chi hoặc thu ngay ở Tổng quan. Dùng ô tìm kiếm, bộ lọc nâng cao hoặc xuất CSV ở mục Giao dịch.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 text-[#007766] flex items-center justify-center">
                    <PieChart aria-hidden="true" className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    2. Theo dõi ngân sách
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Biểu đồ tròn và hạn mức tháng ({formatVND(numericBudget)}) giúp bạn biết danh mục nào sắp vượt mức để điều chỉnh sớm.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 text-[#007766] flex items-center justify-center">
                    <PiggyBank aria-hidden="true" className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    3. Góp tiết kiệm mỗi ngày
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Mục nhắc nhở trên Tổng quan tính sẵn số tiền cần góp mỗi ngày. Bấm <strong>Góp ngay</strong> để cộng quỹ và tự động đồng bộ tiến độ.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 px-4 py-3 text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-[#007766]">Tóm tắt thiết lập ban đầu của bạn:</p>
                <p className="tabular-nums">
                  • Thu nhập khởi tạo: <strong>{formatVND(numericIncome)}</strong> ({incomeTitle.trim() || 'Lương tháng này'})
                </p>
                <p className="tabular-nums">
                  • Ngân sách chi tiêu tháng: <strong>{formatVND(numericBudget)}</strong>
                </p>
                <p className="tabular-nums">
                  • Mục tiêu đã chọn: <strong>{selectedGoals.length} mục tiêu</strong>
                  {totalDailyEstimate > 0 ? ` (góp dự kiến ~${formatVND(totalDailyEstimate)} / ngày)` : ''}
                </p>
              </div>

              <div className="pt-1 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer disabled:opacity-60"
                >
                  <ArrowLeft aria-hidden="true" className="w-4 h-4" />
                  <span>Quay lại</span>
                </button>
                <button
                  type="button"
                  onClick={handleFinish}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#007766] hover:bg-[#006354] disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
                >
                  <Check aria-hidden="true" className="w-4 h-4" />
                  <span>{busy ? 'Đang khởi tạo...' : 'Bắt đầu sử dụng'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
