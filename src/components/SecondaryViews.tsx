import { useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarClock, Pencil, PiggyBank, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type {
  AuthUser,
  BankAccount,
  CategoryBreakdownItem,
  CategoryItem,
  DailyTrendPoint,
  FinancialSummary,
  SavingsGoal,
  Transaction,
  UserProfile,
} from '../types/expense';
import {
  CATEGORY_COLOR_PALETTE,
  calculateDailySavingsPlan,
  formatCompactVND,
  formatDisplayDate,
  formatVND,
  getTodayISO,
} from '../utils/ledger';
import { BankAccountCard } from './BankAccountCard';
import { SecuritySettingsPanel } from './SecuritySettingsPanel';

/* ======================== BUDGETS VIEW ======================== */

interface BudgetsViewProps {
  categories: CategoryItem[];
  transactions: Transaction[];
  monthlyBudgetTotal: number;
  onUpdateTotalBudget: (amount: number) => void;
  onUpdateCategoryBudget: (categoryId: string, amount: number) => void;
}

export function BudgetsView({
  categories,
  transactions,
  monthlyBudgetTotal,
  onUpdateTotalBudget,
  onUpdateCategoryBudget,
}: BudgetsViewProps) {
  const spentMap = new Map<string, number>();
  let totalExpense = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    totalExpense += tx.amount;
    spentMap.set(tx.category, (spentMap.get(tx.category) ?? 0) + tx.amount);
  }

  const expenseCategories = categories.filter((c) => c.type === 'expense');
  const totalPct =
    monthlyBudgetTotal > 0
      ? Math.round((totalExpense / monthlyBudgetTotal) * 100)
      : 0;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tổng hạn mức ngân sách tháng
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Đã chi {formatVND(totalExpense)} / {formatVND(monthlyBudgetTotal)} ({totalPct}%)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="total-budget-input" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Hạn mức (VNĐ)
            </label>
            <input
              id="total-budget-input"
              type="number"
              step="100000"
              min="0"
              value={monthlyBudgetTotal}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= 0) {
                  onUpdateTotalBudget(Math.round(val));
                }
              }}
              className="w-40 min-h-[38px] px-3 py-1.5 text-sm tabular-nums font-medium text-slate-900 bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="mt-4 w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-transform duration-300 origin-left ${
              totalPct >= 100
                ? 'bg-red-600'
                : totalPct >= 80
                  ? 'bg-amber-600'
                  : 'bg-teal-700'
            }`}
            style={{ transform: `scaleX(${Math.min(1, Math.max(0, totalPct / 100))})` }}
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Hạn mức theo từng danh mục chi tiêu
          </h2>
        </div>

        <ul className="divide-y divide-slate-100">
          {expenseCategories.map((cat) => {
            const spent = spentMap.get(cat.name) ?? 0;
            const limit = cat.budget ?? 0;
            const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
            const remaining = limit - spent;

            return (
              <li
                key={cat.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {cat.name}
                      </span>
                    </div>
                    <span className="text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      Đã chi <strong className="text-slate-900">{formatVND(spent)}</strong>
                      {limit > 0 && ` (${pct}%)`}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-transform duration-300 origin-left ${
                        pct >= 100
                          ? 'bg-red-600'
                          : pct >= 80
                            ? 'bg-amber-600'
                            : 'bg-teal-700'
                      }`}
                      style={{
                        transform: `scaleX(${limit > 0 ? Math.min(1, spent / limit) : 0})`,
                      }}
                    />
                  </div>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {limit === 0
                      ? 'Chưa đặt hạn mức'
                      : remaining >= 0
                        ? `Còn lại ${formatVND(remaining)}`
                        : `Vượt hạn mức ${formatVND(Math.abs(remaining))}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor={`budget-${cat.id}`} className="text-xs text-slate-500 whitespace-nowrap">
                    Hạn mức
                  </label>
                  <input
                    id={`budget-${cat.id}`}
                    type="number"
                    step="100000"
                    min="0"
                    value={limit}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val >= 0) {
                        onUpdateCategoryBudget(cat.id, Math.round(val));
                      }
                    }}
                    className="w-36 min-h-[36px] px-2.5 py-1 text-sm tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ======================== REPORTS VIEW ======================== */

interface ReportsViewProps {
  summary: FinancialSummary;
  categoryBreakdown: CategoryBreakdownItem[];
  dailyTrend: DailyTrendPoint[];
}

export function ReportsView({
  summary,
  categoryBreakdown,
  dailyTrend,
}: ReportsViewProps) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Tổng thu nhập</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-700 mt-1">
            +{formatVND(summary.totalIncome)}
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Tổng chi tiêu</p>
          <p className="text-2xl font-bold tabular-nums text-red-700 mt-1">
            −{formatVND(summary.totalExpense)}
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Tích lũy ròng</p>
          <p
            className={`text-2xl font-bold tabular-nums mt-1 ${
              summary.balance >= 0 ? 'text-slate-900' : 'text-red-700'
            }`}
          >
            {summary.balance < 0 ? '−' : '+'}
            {formatVND(summary.balance)}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-1">
          So sánh thu và chi theo ngày
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Biểu đồ cột thể hiện rõ các ngày phát sinh thu nhập và chi tiêu lớn
        </p>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyTrend} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
              <YAxis tickFormatter={(v: number) => formatCompactVND(v)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={56} />
              <Tooltip
                formatter={(value: unknown, name: unknown) => [
                  formatVND(Number(value)),
                  name === 'income' ? 'Thu nhập' : 'Chi tiêu',
                ]}
                contentStyle={{
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="income" fill="#15803d" radius={[4, 4, 0, 0]} maxBarSize={32} />
              <Bar dataKey="expense" fill="#dc2626" radius={[4, 4, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Bảng chi tiết chi tiêu theo danh mục
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                <th className="px-6 py-3">Danh mục</th>
                <th className="px-6 py-3 text-right">Số giao dịch</th>
                <th className="px-6 py-3 text-right">Tỷ trọng</th>
                <th className="px-6 py-3 text-right">Tổng tiền</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categoryBreakdown.map((item) => (
                <tr key={item.name} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3.5 font-medium text-slate-900">
                    <span className="inline-flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-[3px]"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right tabular-nums text-slate-600">
                    {item.count}
                  </td>
                  <td className="px-6 py-3.5 text-right tabular-nums text-slate-600">
                    {item.percentage}%
                  </td>
                  <td className="px-6 py-3.5 text-right tabular-nums font-semibold text-red-700">
                    −{formatVND(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ======================== GOALS VIEW ======================== */

interface GoalsViewProps {
  goals: SavingsGoal[];
  todayIso: string;
  onAddGoal: (goal: Omit<SavingsGoal, 'id'>) => void;
  onUpdateGoal: (goalId: string, patch: Partial<Omit<SavingsGoal, 'id'>>) => void;
  onContributeGoal: (
    goalId: string,
    amount: number,
    options?: { isDailyQuick?: boolean }
  ) => void;
  onRequestWithdraw: (goal: SavingsGoal) => void;
  onDeleteGoal: (goalId: string) => void;
}

interface DailyToggleSwitchProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}

function DailyToggleSwitch({
  id,
  checked,
  onChange,
  label,
  description,
}: DailyToggleSwitchProps) {
  return (
    <div className="flex items-start justify-between gap-3 py-1">
      <label htmlFor={id} className="cursor-pointer select-none">
        <span className="block text-xs font-medium text-slate-800">{label}</span>
        {description && (
          <span className="block text-[11px] text-slate-500 mt-0.5">{description}</span>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007766] ${
          checked ? 'bg-[#007766]' : 'bg-slate-300'
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export function GoalsView({
  goals,
  todayIso = getTodayISO(),
  onAddGoal,
  onUpdateGoal,
  onContributeGoal,
  onRequestWithdraw,
  onDeleteGoal,
}: GoalsViewProps) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [current, setCurrent] = useState('');
  const [deadline, setDeadline] = useState('2027-06-30');
  const [dailySplitEnabled, setDailySplitEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contributeInputs, setContributeInputs] = useState<Record<string, string>>({});

  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editCurrent, setEditCurrent] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editDailySplit, setEditDailySplit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const previewTargetNum = Number(target);
  const previewCurrentNum = current.trim() ? Number(current) : 0;
  const previewPlan =
    Number.isFinite(previewTargetNum) &&
    previewTargetNum > 0 &&
    Number.isFinite(previewCurrentNum) &&
    previewCurrentNum >= 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(deadline)
      ? calculateDailySavingsPlan(
          {
            targetAmount: Math.round(previewTargetNum),
            currentAmount: Math.round(previewCurrentNum),
            deadline,
            contributedToday: 0,
          },
          todayIso
        )
      : null;

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const targetNum = Number(target);
    const currentNum = current.trim() ? Number(current) : 0;
    if (!name.trim()) {
      setError('Vui lòng nhập tên mục tiêu.');
      return;
    }
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setError('Số tiền mục tiêu phải lớn hơn 0.');
      return;
    }
    if (!Number.isFinite(currentNum) || currentNum < 0) {
      setError('Số tiền đã tích lũy không hợp lệ.');
      return;
    }
    onAddGoal({
      name: name.trim(),
      targetAmount: Math.round(targetNum),
      currentAmount: Math.round(currentNum),
      deadline,
      dailySplitEnabled,
    });
    setName('');
    setTarget('');
    setCurrent('');
    setError(null);
  }

  function startEditGoal(goal: SavingsGoal) {
    setEditingGoalId(goal.id);
    setEditName(goal.name);
    setEditTarget(String(goal.targetAmount));
    setEditCurrent(String(goal.currentAmount));
    setEditDeadline(goal.deadline);
    setEditNote(goal.note ?? '');
    setEditDailySplit(Boolean(goal.dailySplitEnabled));
    setEditError(null);
  }

  function handleSaveEdit(e: FormEvent, goalId: string) {
    e.preventDefault();
    const targetNum = Number(editTarget);
    const currentNum = editCurrent.trim() ? Number(editCurrent) : 0;
    if (!editName.trim()) {
      setEditError('Vui lòng nhập tên mục tiêu.');
      return;
    }
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setEditError('Số tiền mục tiêu phải lớn hơn 0.');
      return;
    }
    if (!Number.isFinite(currentNum) || currentNum < 0) {
      setEditError('Số tiền đã tích lũy không hợp lệ.');
      return;
    }
    onUpdateGoal(goalId, {
      name: editName.trim(),
      targetAmount: Math.round(targetNum),
      currentAmount: Math.round(currentNum),
      deadline: editDeadline,
      note: editNote.trim() || undefined,
      dailySplitEnabled: editDailySplit,
    });
    setEditingGoalId(null);
    setEditError(null);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5">
        <h2 className="text-[15px] font-semibold text-slate-900 mb-3">
          Tạo mục tiêu mới
        </h2>
        <form onSubmit={handleAdd} className="space-y-3" noValidate>
          <div>
            <label htmlFor="goal-name" className="block text-xs font-medium text-slate-700 mb-1">
              Tên mục tiêu
            </label>
            <input
              id="goal-name"
              type="text"
              placeholder="Ví dụ: Du lịch Đà Nẵng"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="goal-target" className="block text-xs font-medium text-slate-700 mb-1">
              Số tiền mục tiêu (VNĐ)
            </label>
            <input
              id="goal-target"
              type="number"
              placeholder="15000000"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="goal-current" className="block text-xs font-medium text-slate-700 mb-1">
              Đã tích lũy (VNĐ)
            </label>
            <input
              id="goal-current"
              type="number"
              placeholder="0"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="goal-deadline" className="block text-xs font-medium text-slate-700 mb-1">
              Ngày hoàn thành dự kiến
            </label>
            <input
              id="goal-deadline"
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded-lg"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 space-y-2">
            <DailyToggleSwitch
              id="goal-daily-split"
              checked={dailySplitEnabled}
              onChange={setDailySplitEnabled}
              label="Chia nhỏ góp theo ngày"
              description="Tự động nhắc góp mỗi ngày trên Tổng quan"
            />
            {dailySplitEnabled && (
              <p className="text-xs font-medium text-[#007766] tabular-nums bg-teal-50/90 border border-teal-200/70 rounded-lg px-2.5 py-1.5">
                {previewPlan && previewPlan.dailyAmount > 0
                  ? `Dự kiến cần góp: ~${formatVND(previewPlan.dailyAmount)} / ngày (Còn ${previewPlan.daysRemaining} ngày)`
                  : previewPlan && previewPlan.isGoalCompleted
                    ? 'Mục tiêu đã đủ số tiền cần tích lũy.'
                    : 'Dự kiến cần góp: ~-- đ / ngày (nhập số tiền mục tiêu để tính)'}
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="w-full min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[#007766] hover:bg-[#006354] rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm mục tiêu</span>
          </button>
        </form>
      </div>

      <div className="lg:col-span-8 space-y-4">
        {goals.length === 0 ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-10 text-center text-sm text-slate-500">
            Chưa có mục tiêu tiết kiệm nào. Hãy tạo mục tiêu đầu tiên bên cạnh.
          </div>
        ) : (
          goals.map((goal) => {
            const pct =
              goal.targetAmount > 0
                ? Math.round((goal.currentAmount / goal.targetAmount) * 100)
                : 0;
            const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
            const contributeVal = contributeInputs[goal.id] ?? '';
            const dailyEnabled = Boolean(goal.dailySplitEnabled);
            const plan = calculateDailySavingsPlan(goal, todayIso);
            const isEditing = editingGoalId === goal.id;
            const editPreviewPlan =
              isEditing &&
              Number.isFinite(Number(editTarget)) &&
              Number(editTarget) > 0 &&
              /^\d{4}-\d{2}-\d{2}$/.test(editDeadline)
                ? calculateDailySavingsPlan(
                    {
                      targetAmount: Math.round(Number(editTarget)),
                      currentAmount: Math.max(0, Math.round(Number(editCurrent) || 0)),
                      deadline: editDeadline,
                      contributedToday: goal.contributedToday,
                      lastContributionDate: goal.lastContributionDate,
                    },
                    todayIso
                  )
                : null;

            return (
              <div
                key={goal.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3"
              >
                {isEditing ? (
                  <form onSubmit={(e) => handleSaveEdit(e, goal.id)} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Chỉnh sửa mục tiêu
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingGoalId(null)}
                        aria-label="Hủy chỉnh sửa mục tiêu"
                        className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`edit-name-${goal.id}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Tên mục tiêu
                        </label>
                        <input
                          id={`edit-name-${goal.id}`}
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full min-h-[36px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-target-${goal.id}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Số tiền mục tiêu (VNĐ)
                        </label>
                        <input
                          id={`edit-target-${goal.id}`}
                          type="number"
                          value={editTarget}
                          onChange={(e) => setEditTarget(e.target.value)}
                          className="w-full min-h-[36px] px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-current-${goal.id}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Đã tích lũy (VNĐ)
                        </label>
                        <input
                          id={`edit-current-${goal.id}`}
                          type="number"
                          value={editCurrent}
                          onChange={(e) => setEditCurrent(e.target.value)}
                          className="w-full min-h-[36px] px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-deadline-${goal.id}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Ngày hoàn thành dự kiến
                        </label>
                        <input
                          id={`edit-deadline-${goal.id}`}
                          type="date"
                          value={editDeadline}
                          onChange={(e) => setEditDeadline(e.target.value)}
                          className="w-full min-h-[36px] px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-note-${goal.id}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Ghi chú
                        </label>
                        <input
                          id={`edit-note-${goal.id}`}
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          className="w-full min-h-[36px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 space-y-2">
                      <DailyToggleSwitch
                        id={`edit-daily-${goal.id}`}
                        checked={editDailySplit}
                        onChange={setEditDailySplit}
                        label="Chia nhỏ góp theo ngày"
                      />
                      {editDailySplit && editPreviewPlan && editPreviewPlan.dailyAmount > 0 && (
                        <p className="text-xs font-medium text-[#007766] tabular-nums">
                          Dự kiến cần góp: ~{formatVND(editPreviewPlan.dailyAmount)} / ngày (Còn {editPreviewPlan.daysRemaining} ngày)
                        </p>
                      )}
                    </div>

                    {editError && (
                      <p role="alert" className="text-xs font-medium text-red-700">
                        {editError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingGoalId(null)}
                        className="min-h-[34px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        className="min-h-[34px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#007766] hover:bg-[#006354] rounded-lg cursor-pointer"
                      >
                        Lưu thay đổi
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {goal.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          Hạn {formatDisplayDate(goal.deadline)}
                          {goal.note ? ` · ${goal.note}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditGoal(goal)}
                          aria-label={`Chỉnh sửa mục tiêu ${goal.name}`}
                          className="p-1.5 text-slate-400 hover:text-[#007766] hover:bg-teal-50 rounded-lg cursor-pointer transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGoal(goal.id)}
                          aria-label={`Xóa mục tiêu ${goal.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="tabular-nums font-bold text-slate-900">
                        {formatVND(goal.currentAmount)}{' '}
                        <span className="font-normal text-slate-500">
                          / {formatVND(goal.targetAmount)}
                        </span>
                      </span>
                      <span className="tabular-nums font-semibold text-[#007766]">
                        {pct}%
                      </span>
                    </div>

                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#007766] transition-transform duration-300 origin-left"
                        style={{ transform: `scaleX(${Math.min(1, pct / 100)})` }}
                      />
                    </div>

                    {/* Khung nhỏ nổi bật hiển thị thông tin chia nhỏ góp theo ngày */}
                    {dailyEnabled ? (
                      <div
                        data-testid={`daily-box-${goal.id}`}
                        className={`rounded-xl border px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          plan.isDoneToday
                            ? 'bg-emerald-50/70 border-emerald-200/80'
                            : 'bg-teal-50/60 border-teal-200/80'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 tabular-nums">
                            <CalendarClock
                              aria-hidden="true"
                              className="w-3.5 h-3.5 text-[#007766] shrink-0"
                            />
                            <span>
                              {plan.isGoalCompleted
                                ? 'Góp theo ngày: Đã hoàn thành mục tiêu'
                                : `Góp theo ngày: ${formatVND(plan.dailyAmount)} / ngày (${
                                    plan.isOverdue
                                      ? 'Đã quá hạn'
                                      : `Còn ${plan.daysRemaining} ngày`
                                  })`}
                            </span>
                          </div>
                          {plan.isDoneToday ? (
                            <p className="text-xs font-semibold text-emerald-700 tabular-nums">
                              Hôm nay: Đã góp {formatVND(plan.contributedToday)} ✓
                            </p>
                          ) : plan.isGoalCompleted ? (
                            <p className="text-xs font-medium text-emerald-700">
                              Bạn đã tích lũy đủ số tiền cho mục tiêu này.
                            </p>
                          ) : (
                            <p className="text-xs text-slate-600 tabular-nums">
                              {plan.contributedToday > 0
                                ? `Hôm nay: Đã góp ${formatVND(plan.contributedToday)} / ${formatVND(plan.dailyAmount)}`
                                : `Hôm nay: Chưa góp (0 / ${formatVND(plan.dailyAmount)})`}
                            </p>
                          )}
                        </div>

                        {plan.isDoneToday ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0 whitespace-nowrap">
                            Đã góp hôm nay ✓
                          </span>
                        ) : !plan.isGoalCompleted && plan.remainingToday > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onContributeGoal(goal.id, plan.remainingToday, {
                                isDailyQuick: true,
                              })
                            }
                            aria-label={`Góp hôm nay ${formatVND(plan.remainingToday)} cho ${goal.name}`}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-semibold text-white bg-[#007766] hover:bg-[#006354] rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            <PiggyBank aria-hidden="true" className="w-3.5 h-3.5" />
                            <span>
                              + Góp hôm nay ({formatCompactVND(plan.remainingToday)})
                            </span>
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3.5 py-2">
                        <span className="text-xs text-slate-500">
                          Chưa bật chia nhỏ góp theo ngày
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateGoal(goal.id, { dailySplitEnabled: true })
                          }
                          className="text-xs font-semibold text-[#007766] hover:text-[#00594c] whitespace-nowrap cursor-pointer"
                        >
                          Bật góp theo ngày
                        </button>
                      </div>
                    )}

                    <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {remaining === 0
                          ? 'Đã hoàn thành mục tiêu'
                          : `Còn thiếu ${formatVND(remaining)}`}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="10000"
                          placeholder="Số tiền nộp"
                          aria-label={`Số tiền nộp cho ${goal.name}`}
                          value={contributeVal}
                          onChange={(e) =>
                            setContributeInputs((prev) => ({
                              ...prev,
                              [goal.id]: e.target.value,
                            }))
                          }
                          className="w-36 min-h-[34px] px-2.5 py-1 text-xs tabular-nums border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const amt = Number(contributeVal);
                            if (Number.isFinite(amt) && amt > 0) {
                              onContributeGoal(goal.id, Math.round(amt));
                              setContributeInputs((prev) => ({
                                ...prev,
                                [goal.id]: '',
                              }));
                            }
                          }}
                          className="min-h-[34px] px-3 py-1 text-xs font-medium text-white bg-slate-800 hover:bg-slate-900 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          Cộng thêm
                        </button>
                        <button
                          type="button"
                          disabled={goal.currentAmount <= 0}
                          onClick={() => onRequestWithdraw(goal)}
                          aria-label={`Rút tiền từ mục tiêu ${goal.name}`}
                          className="min-h-[34px] px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          Rút tiền
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ======================== CATEGORIES VIEW ======================== */

interface CategoriesViewProps {
  categories: CategoryItem[];
  onAddCategory: (cat: Omit<CategoryItem, 'id'>) => void;
  onDeleteCategory: (id: string) => void;
}

export function CategoriesView({
  categories,
  onAddCategory,
  onDeleteCategory,
}: CategoriesViewProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [color, setColor] = useState(CATEGORY_COLOR_PALETTE[0]);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tên danh mục.');
      return;
    }
    if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setError('Danh mục này đã tồn tại.');
      return;
    }
    onAddCategory({
      name: trimmed,
      type,
      color,
      budget: type === 'expense' ? 1000000 : undefined,
    });
    setName('');
    setError(null);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5">
        <h2 className="text-[15px] font-semibold text-slate-900 mb-3">
          Thêm danh mục mới
        </h2>
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div>
            <label htmlFor="cat-name" className="block text-xs font-medium text-slate-700 mb-1">
              Tên danh mục
            </label>
            <input
              id="cat-name"
              type="text"
              placeholder="Ví dụ: Sức khỏe, Học tập..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1">
              Loại danh mục
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setType('expense')}
                className={`min-h-[34px] text-xs font-medium rounded-md cursor-pointer ${
                  type === 'expense' ? 'bg-white text-red-700 shadow-sm font-semibold' : 'text-slate-600'
                }`}
              >
                Chi tiêu
              </button>
              <button
                type="button"
                onClick={() => setType('income')}
                className={`min-h-[34px] text-xs font-medium rounded-md cursor-pointer ${
                  type === 'income' ? 'bg-white text-emerald-700 shadow-sm font-semibold' : 'text-slate-600'
                }`}
              >
                Thu nhập
              </button>
            </div>
          </div>
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Màu hiển thị biểu đồ
            </span>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Chọn màu ${hex}`}
                  className={`w-7 h-7 rounded-md cursor-pointer transition-transform ${
                    color === hex ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="w-full min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            Thêm danh mục
          </button>
        </form>
      </div>

      <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Danh sách danh mục ({categories.length})
          </h2>
        </div>
        <ul className="divide-y divide-slate-100">
          {categories.map((cat) => (
            <li
              key={cat.id}
              className="px-6 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-[4px] shrink-0"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="text-sm font-medium text-slate-900 truncate">
                  {cat.name}
                </span>
                <span
                  className={`text-xs font-medium ${
                    cat.type === 'income' ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {cat.type === 'income' ? 'Thu nhập' : 'Chi tiêu'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onDeleteCategory(cat.id)}
                disabled={categories.filter((c) => c.type === cat.type).length <= 1}
                aria-label={`Xóa danh mục ${cat.name}`}
                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ======================== SETTINGS VIEW ======================== */

interface SettingsViewProps {
  profile: UserProfile;
  authUser: AuthUser;
  bankAccount: BankAccount | null;
  onUpdateProfile: (profile: UserProfile) => void;
  onSaveBankAccount: (payload: {
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  }) => Promise<boolean>;
  onDeleteBankAccount: () => Promise<boolean>;
  onUserUpdated: (user: AuthUser) => void;
  onResetSampleData: () => void;
  onExportCSV: () => void;
  onLogout: () => void;
}

export function SettingsView({
  profile,
  authUser,
  bankAccount,
  onUpdateProfile,
  onSaveBankAccount,
  onDeleteBankAccount,
  onUserUpdated,
  onResetSampleData,
  onExportCSV,
  onLogout,
}: SettingsViewProps) {
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onUpdateProfile({
      ...profile,
      name: name.trim(),
      email: email.trim() || profile.email,
    });
    setSavedMsg('Đã lưu thông tin người dùng.');
    window.setTimeout(() => setSavedMsg(null), 2500);
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-1">
          Thông tin tài khoản
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Tên đăng nhập: <span className="font-semibold text-slate-700">@{authUser.username}</span>
        </p>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-slate-700 mb-1">
              Tên hiển thị
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="profile-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email
            </label>
            <input
              id="profile-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              Lưu thay đổi
            </button>
            {savedMsg && (
              <span className="text-xs font-medium text-emerald-700">{savedMsg}</span>
            )}
          </div>
        </form>
      </div>

      <BankAccountCard
        bankAccount={bankAccount}
        onSave={onSaveBankAccount}
        onDelete={onDeleteBankAccount}
      />

      <SecuritySettingsPanel
        user={authUser}
        onUserUpdated={onUserUpdated}
        onLogout={onLogout}
      />

      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Quản lý dữ liệu
        </h2>
        <p className="text-sm text-slate-600">
          Dữ liệu giao dịch, ngân sách và mục tiêu được lưu tách biệt hoàn toàn theo tài khoản của bạn.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onExportCSV}
            className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            Xuất sao lưu CSV
          </button>
          <button
            type="button"
            onClick={onResetSampleData}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Khôi phục dữ liệu mẫu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
