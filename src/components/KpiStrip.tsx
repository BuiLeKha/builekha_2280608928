import type { FinancialSummary, SavingsGoal } from '../types/expense';
import { formatVND } from '../utils/ledger';

interface KpiStripProps {
  summary: FinancialSummary;
  monthlyBudgetTotal: number;
  primaryGoal: SavingsGoal | null;
  onOpenBudgets: () => void;
  onOpenGoals: () => void;
}

export function KpiStrip({
  summary,
  monthlyBudgetTotal,
  primaryGoal,
  onOpenBudgets,
  onOpenGoals,
}: KpiStripProps) {
  const isNegativeBalance = summary.balance < 0;
  const budgetPercent =
    monthlyBudgetTotal > 0
      ? Math.round((summary.totalExpense / monthlyBudgetTotal) * 100)
      : 0;
  const budgetClamped = Math.min(100, Math.max(0, budgetPercent));

  const goalPercent =
    primaryGoal && primaryGoal.targetAmount > 0
      ? Math.round((primaryGoal.currentAmount / primaryGoal.targetAmount) * 100)
      : 0;
  const goalClamped = Math.min(100, Math.max(0, goalPercent));

  const totalTxCount = summary.incomeCount + summary.expenseCount;

  return (
    <section
      aria-label="Các chỉ số tài chính chính"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5"
    >
      {/* 1. Số dư hiện tại */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-col justify-between gap-1.5">
        <p className="text-[12px] font-medium text-slate-600">Số dư hiện tại</p>
        <p
          data-testid="summary-balance"
          className={`tabular-nums text-xl font-bold leading-tight whitespace-nowrap ${
            isNegativeBalance ? 'text-red-700' : 'text-slate-900'
          }`}
        >
          {isNegativeBalance ? '−' : ''}
          {formatVND(summary.balance)}
        </p>
        <p className="text-[11px] text-slate-500 tabular-nums">
          {totalTxCount} giao dịch · Tỷ lệ chi {summary.expenseRatio}%
        </p>
      </div>

      {/* 2. Tổng thu nhập */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-col justify-between gap-1.5">
        <p className="text-[12px] font-medium text-slate-600">Tổng thu nhập</p>
        <p
          data-testid="summary-income"
          className="tabular-nums text-xl font-bold leading-tight text-emerald-700 whitespace-nowrap"
        >
          +{formatVND(summary.totalIncome)}
        </p>
        <p className="text-[11px] text-slate-500 tabular-nums">
          {summary.incomeCount} khoản thu
        </p>
      </div>

      {/* 3. Tổng chi tiêu */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-col justify-between gap-1.5">
        <p className="text-[12px] font-medium text-slate-600">Tổng chi tiêu</p>
        <p
          data-testid="summary-expense"
          className="tabular-nums text-xl font-bold leading-tight text-red-700 whitespace-nowrap"
        >
          −{formatVND(summary.totalExpense)}
        </p>
        <p className="text-[11px] text-slate-500 tabular-nums">
          {summary.expenseCount} khoản chi
        </p>
      </div>

      {/* 4. Hạn mức ngân sách */}
      <button
        type="button"
        onClick={onOpenBudgets}
        className="bg-white border border-slate-200/90 hover:border-slate-300 rounded-xl p-4 flex flex-col justify-between gap-2 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-baseline justify-between gap-2 w-full">
          <span className="text-[12px] font-medium text-slate-600">
            Hạn mức ngân sách
          </span>
          <span
            className={`text-[12px] font-semibold tabular-nums ${
              budgetPercent >= 90
                ? 'text-red-700'
                : budgetPercent >= 70
                  ? 'text-amber-700'
                  : 'text-teal-700'
            }`}
          >
            {budgetPercent}%
          </span>
        </div>
        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-transform duration-300 origin-left ${
              budgetPercent >= 90
                ? 'bg-red-600'
                : budgetPercent >= 70
                  ? 'bg-amber-600'
                  : 'bg-teal-700'
            }`}
            style={{ transform: `scaleX(${budgetClamped / 100})` }}
          />
        </div>
        <p className="text-[11px] text-slate-500 tabular-nums truncate w-full">
          {formatVND(summary.totalExpense)} / {formatVND(monthlyBudgetTotal)}
        </p>
      </button>

      {/* 5. Mục tiêu tích lũy */}
      <button
        type="button"
        onClick={onOpenGoals}
        className="bg-white border border-slate-200/90 hover:border-slate-300 rounded-xl p-4 flex flex-col justify-between gap-2 text-left transition-colors cursor-pointer sm:col-span-2 xl:col-span-1"
      >
        <div className="flex items-baseline justify-between gap-2 w-full">
          <span className="text-[12px] font-medium text-slate-600 truncate">
            {primaryGoal ? primaryGoal.name : 'Mục tiêu tích lũy'}
          </span>
          <span className="text-[12px] font-semibold tabular-nums text-sky-700 shrink-0">
            {goalPercent}%
          </span>
        </div>
        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full bg-sky-700 transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${goalClamped / 100})` }}
          />
        </div>
        <p className="text-[11px] text-slate-500 tabular-nums truncate w-full">
          {primaryGoal
            ? `${formatVND(primaryGoal.currentAmount)} / ${formatVND(primaryGoal.targetAmount)}`
            : 'Chưa có mục tiêu nào'}
        </p>
      </button>
    </section>
  );
}
