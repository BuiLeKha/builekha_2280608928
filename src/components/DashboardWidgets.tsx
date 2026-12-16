import { Check, PiggyBank } from 'lucide-react';
import type {
  BillReminder,
  CategoryItem,
  FinancialSummary,
  SavingsGoal,
  Transaction,
} from '../types/expense';
import {
  calculateDailySavingsPlan,
  formatCompactVND,
  formatDisplayDate,
  formatVND,
  getTodayISO,
} from '../utils/ledger';

interface DashboardWidgetsProps {
  categories: CategoryItem[];
  transactions: Transaction[];
  bills: BillReminder[];
  goals: SavingsGoal[];
  todayIso?: string;
  summary: FinancialSummary;
  monthlyBudgetTotal: number;
  onMarkBillPaid: (bill: BillReminder) => void;
  onQuickContributeGoal: (goalId: string, amount: number) => void;
  onOpenBudgets: () => void;
  onOpenReports: () => void;
  onOpenGoals: () => void;
}

export function DashboardWidgets({
  categories,
  transactions,
  bills,
  goals,
  todayIso = getTodayISO(),
  summary,
  monthlyBudgetTotal,
  onMarkBillPaid,
  onQuickContributeGoal,
  onOpenBudgets,
  onOpenReports,
  onOpenGoals,
}: DashboardWidgetsProps) {
  const spentByCategory = new Map<string, number>();
  let biggestExpense: Transaction | null = null;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    spentByCategory.set(
      tx.category,
      (spentByCategory.get(tx.category) ?? 0) + tx.amount
    );
    if (!biggestExpense || tx.amount > biggestExpense.amount) {
      biggestExpense = tx;
    }
  }

  const budgetRows = categories
    .filter((c) => c.type === 'expense' && (c.budget ?? 0) > 0)
    .map((c) => {
      const spent = spentByCategory.get(c.name) ?? 0;
      const limit = c.budget ?? 0;
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      return {
        id: c.id,
        name: c.name,
        color: c.color,
        spent,
        limit,
        pct,
      };
    })
    .slice(0, 5);

  const avgExpense =
    summary.expenseCount > 0
      ? Math.round(summary.totalExpense / summary.expenseCount)
      : 0;
  const remainingBudget = monthlyBudgetTotal - summary.totalExpense;
  const savingsRate =
    summary.totalIncome > 0
      ? Math.round(((summary.totalIncome - summary.totalExpense) / summary.totalIncome) * 100)
      : 0;

  return (
    <section
      aria-label="Các tiện ích theo dõi bổ sung"
      className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start"
    >
      {/* Widget 1: Ngân sách tháng này */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">
              Ngân sách tháng này
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Đã chi so với hạn mức từng danh mục
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenBudgets}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Điều chỉnh
          </button>
        </div>

        <ul className="space-y-3.5 flex-1">
          {budgetRows.map((row) => {
            const clamped = Math.min(100, Math.max(0, row.pct));
            const barColor =
              row.pct >= 100
                ? 'bg-red-600'
                : row.pct >= 80
                  ? 'bg-amber-600'
                  : 'bg-teal-700';
            return (
              <li key={row.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 truncate">
                    {row.name}
                  </span>
                  <span className="tabular-nums text-slate-600 whitespace-nowrap">
                    <span className="font-semibold text-slate-900">
                      {formatCompactVND(row.spent)}
                    </span>{' '}
                    / {formatCompactVND(row.limit)} ({row.pct}%)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-transform duration-300 origin-left ${barColor}`}
                    style={{ transform: `scaleX(${clamped / 100})` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Cột giữa: Nhắc nhở góp quỹ tiết kiệm hôm nay + Nhắc nhở hóa đơn sắp tới */}
      <div className="flex flex-col gap-4">
        <div
          data-testid="daily-savings-reminder-card"
          className="bg-white border border-teal-200/80 rounded-2xl p-5 flex flex-col"
        >
          <div className="flex items-start gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-[#007766]/10 text-[#007766] flex items-center justify-center shrink-0">
              <PiggyBank aria-hidden="true" className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[#007766] leading-snug">
                Nhắc nhở góp quỹ tiết kiệm hôm nay
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Góp tích lũy nhỏ mỗi ngày để đạt mục tiêu
              </p>
            </div>
          </div>

          {(() => {
            const dailyGoals = goals.filter((g) => Boolean(g.dailySplitEnabled));
            if (dailyGoals.length === 0) {
              return (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3.5 py-3 flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Chưa có mục tiêu nào bật góp theo ngày.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenGoals}
                    className="text-xs font-semibold text-[#007766] hover:text-[#00594c] whitespace-nowrap cursor-pointer"
                  >
                    Thiết lập
                  </button>
                </div>
              );
            }

            return (
              <ul className="divide-y divide-slate-100">
                {dailyGoals.map((goal) => {
                  const plan = calculateDailySavingsPlan(goal, todayIso);
                  return (
                    <li
                      key={goal.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          Góp: {goal.name}
                        </p>
                        {plan.isDoneToday ? (
                          <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 mt-0.5">
                            Đã góp hôm nay ✓
                          </p>
                        ) : plan.isGoalCompleted ? (
                          <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                            Đã hoàn thành mục tiêu ✓
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                            Hôm nay cần góp:{' '}
                            <span className="font-semibold text-[#007766] whitespace-nowrap">
                              {formatVND(plan.remainingToday)}
                            </span>{' '}
                            <span className="whitespace-nowrap">
                              · Hạn {formatDisplayDate(goal.deadline)}
                            </span>
                          </p>
                        )}
                      </div>

                      {plan.isDoneToday || plan.isGoalCompleted ? (
                        <button
                          type="button"
                          onClick={onOpenGoals}
                          className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-[#007766] bg-teal-50/80 hover:bg-teal-100/80 border border-teal-200/70 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Xem tiến độ
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onQuickContributeGoal(goal.id, plan.remainingToday)
                          }
                          aria-label={`Góp ngay ${formatVND(plan.remainingToday)} cho ${goal.name}`}
                          className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 text-xs font-semibold text-white bg-[#007766] hover:bg-[#006354] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <PiggyBank aria-hidden="true" className="w-3.5 h-3.5" />
                          <span>Góp ngay</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            );
          })()}
        </div>

        {/* Widget 2: Nhắc nhở hóa đơn sắp tới */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col flex-1">
          <div className="mb-4">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Nhắc nhở hóa đơn sắp tới
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Đánh dấu thanh toán để tự động ghi vào chi tiêu
            </p>
          </div>

          <ul className="divide-y divide-slate-100 flex-1">
            {bills.map((bill) => (
              <li
                key={bill.id}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p
                    className={`text-sm font-medium truncate ${
                      bill.paid
                        ? 'text-slate-400 line-through'
                        : 'text-slate-900'
                    }`}
                  >
                    {bill.title}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                    Hạn {formatDisplayDate(bill.dueDate)} ·{' '}
                    <span className="font-semibold text-slate-700">
                      {formatVND(bill.amount)}
                    </span>
                  </p>
                </div>

                {bill.paid ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0 whitespace-nowrap">
                    <Check aria-hidden="true" className="w-3.5 h-3.5" />
                    Đã trả
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onMarkBillPaid(bill)}
                    className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200/80 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Thanh toán
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Widget 3: Thống kê nhanh */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">
              Thống kê nhanh
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tóm tắt hiệu quả chi tiêu hiện tại
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenReports}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Xem báo cáo
          </button>
        </div>

        <dl className="divide-y divide-slate-100 text-sm flex-1">
          <div className="py-2.5 first:pt-0 flex items-baseline justify-between gap-3">
            <dt className="text-slate-600">Tỷ lệ chi / thu</dt>
            <dd className="tabular-nums font-semibold text-slate-900">
              {summary.expenseRatio}%
            </dd>
          </div>
          <div className="py-2.5 flex items-baseline justify-between gap-3">
            <dt className="text-slate-600">Tỷ lệ tiết kiệm</dt>
            <dd
              className={`tabular-nums font-semibold ${
                savingsRate >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {savingsRate}%
            </dd>
          </div>
          <div className="py-2.5 flex items-baseline justify-between gap-3">
            <dt className="text-slate-600">Chi tiêu trung bình/lần</dt>
            <dd className="tabular-nums font-semibold text-slate-900">
              {formatVND(avgExpense)}
            </dd>
          </div>
          <div className="py-2.5 flex items-baseline justify-between gap-3">
            <dt className="text-slate-600">Ngân sách còn lại</dt>
            <dd
              className={`tabular-nums font-semibold ${
                remainingBudget < 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {remainingBudget < 0 ? '−' : ''}
              {formatVND(remainingBudget)}
            </dd>
          </div>
          <div className="py-2.5 last:pb-0 flex items-baseline justify-between gap-3">
            <dt className="text-slate-600 truncate">Khoản chi lớn nhất</dt>
            <dd className="text-right min-w-0">
              {biggestExpense ? (
                <span className="tabular-nums font-semibold text-red-700 whitespace-nowrap">
                  {formatVND(biggestExpense.amount)}
                </span>
              ) : (
                <span className="text-slate-400">Chưa có</span>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
