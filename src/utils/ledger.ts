import type {
  AdvancedFilters,
  AppState,
  BillReminder,
  CategoryBreakdownItem,
  CategoryItem,
  DailySavingsPlan,
  DailyTrendPoint,
  FilterType,
  FinancialSummary,
  QuickPickPreset,
  SavingsGoal,
  SuggestedGoalItem,
  Transaction,
  TransactionFormValues,
  TransactionType,
  UserProfile,
  ValidationErrors,
} from '../types/expense';

export const EMPTY_ADVANCED_FILTERS: AdvancedFilters = {
  category: 'all',
  dateFrom: '',
  dateTo: '',
  minAmount: '',
  maxAmount: '',
};

export const CATEGORY_COLOR_PALETTE = [
  '#0F766E', // Teal
  '#2563EB', // Blue
  '#D97706', // Amber
  '#DC2626', // Red
  '#475569', // Slate
  '#059669', // Emerald
  '#7C3AED', // Violet
  '#EA580C', // Orange
];

export const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: 'cat-food', name: 'Ăn uống', type: 'expense', color: '#0F766E', budget: 3500000 },
  { id: 'cat-transport', name: 'Đi lại', type: 'expense', color: '#2563EB', budget: 1200000 },
  { id: 'cat-entertainment', name: 'Giải trí', type: 'expense', color: '#D97706', budget: 1000000 },
  { id: 'cat-bills', name: 'Hóa đơn', type: 'expense', color: '#DC2626', budget: 2500000 },
  { id: 'cat-shopping', name: 'Mua sắm', type: 'expense', color: '#059669', budget: 1500000 },
  { id: 'cat-savings', name: 'Tiết kiệm', type: 'expense', color: '#007766', budget: 0 },
  { id: 'cat-other-exp', name: 'Khác', type: 'expense', color: '#475569', budget: 800000 },
  { id: 'cat-salary', name: 'Lương', type: 'income', color: '#15803D' },
  { id: 'cat-bonus', name: 'Thưởng', type: 'income', color: '#0F766E' },
  { id: 'cat-other-inc', name: 'Thu nhập khác', type: 'income', color: '#0369A1' },
];

// Dữ liệu mẫu khớp chính xác:
// 2 khoản thu (+21.000.000 đ), 6 khoản chi (-2.090.000 đ) => Số dư: 18.910.000 đ, tỷ lệ chi 10%
export const DEFAULT_TRANSACTIONS: Transaction[] = [
  {
    id: 'seed-1',
    title: 'Ăn sáng',
    amount: 30000,
    type: 'expense',
    category: 'Ăn uống',
    date: '2026-12-16',
    note: 'Bánh mì ốp la và trà đá gần công ty',
    createdAt: 1765843200000,
  },
  {
    id: 'seed-2',
    title: 'Cơm trưa văn phòng',
    amount: 65000,
    type: 'expense',
    category: 'Ăn uống',
    date: '2026-12-14',
    note: 'Cơm phần cùng đồng nghiệp',
    createdAt: 1765670400000,
  },
  {
    id: 'seed-3',
    title: 'Đổ xăng xe máy',
    amount: 85000,
    type: 'expense',
    category: 'Đi lại',
    date: '2026-12-13',
    note: 'Đổ đầy bình RON 95',
    createdAt: 1765584000000,
  },
  {
    id: 'seed-4',
    title: 'Vé xem phim cuối tuần',
    amount: 220000,
    type: 'expense',
    category: 'Giải trí',
    date: '2026-12-12',
    note: 'Suất chiếu tối thứ 7 kèm bắp nước',
    createdAt: 1765497600000,
  },
  {
    id: 'seed-5',
    title: 'Thưởng dự án hoàn thành',
    amount: 2500000,
    type: 'income',
    category: 'Thưởng',
    date: '2026-12-10',
    note: 'Thưởng bàn giao đúng tiến độ quý 4',
    createdAt: 1765324800000,
  },
  {
    id: 'seed-6',
    title: 'Mua đồ siêu thị tuần',
    amount: 740000,
    type: 'expense',
    category: 'Ăn uống',
    date: '2026-12-09',
    note: 'Thực phẩm tươi sống, sữa, rau củ cả tuần',
    createdAt: 1765238400000,
  },
  {
    id: 'seed-7',
    title: 'Tiền internet và điện nước',
    amount: 950000,
    type: 'expense',
    category: 'Hóa đơn',
    date: '2026-12-06',
    note: 'Thanh toán định kỳ tháng 12',
    createdAt: 1764979200000,
  },
  {
    id: 'seed-8',
    title: 'Lương tháng 12',
    amount: 18500000,
    type: 'income',
    category: 'Lương',
    date: '2026-12-05',
    note: 'Lương định kỳ ngày 05 hàng tháng',
    createdAt: 1764892800000,
  },
];

export const DEFAULT_GOALS: SavingsGoal[] = [
  {
    id: 'goal-laptop',
    name: 'Mua laptop mới',
    targetAmount: 15000000,
    currentAmount: 6750000,
    deadline: '2027-04-30',
    note: 'Tiết kiệm nâng cấp máy làm việc',
    dailySplitEnabled: true,
    contributedToday: 0,
  },
  {
    id: 'goal-emergency',
    name: 'Quỹ dự phòng 3 tháng',
    targetAmount: 30000000,
    currentAmount: 12000000,
    deadline: '2027-08-15',
    note: 'Dự phòng tương đương 3 tháng sinh hoạt',
    dailySplitEnabled: true,
    contributedToday: 0,
  },
];

export const DEFAULT_BILLS: BillReminder[] = [
  {
    id: 'bill-rent',
    title: 'Tiền nhà tháng 12',
    amount: 4500000,
    dueDate: '2026-12-25',
    category: 'Hóa đơn',
    paid: false,
  },
  {
    id: 'bill-electric',
    title: 'Tiền điện sinh hoạt',
    amount: 620000,
    dueDate: '2026-12-20',
    category: 'Hóa đơn',
    paid: false,
  },
  {
    id: 'bill-phone',
    title: 'Gói cước 4G & di động',
    amount: 150000,
    dueDate: '2026-12-28',
    category: 'Hóa đơn',
    paid: false,
  },
];

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Người dùng',
  email: '',
  monthlyBudgetTotal: 10000000,
};

export const QUICK_PICK_PRESETS: QuickPickPreset[] = [
  { label: 'Ăn sáng', title: 'Ăn sáng', category: 'Ăn uống', type: 'expense', defaultAmount: 35000 },
  { label: 'Cà phê', title: 'Cà phê sáng', category: 'Ăn uống', type: 'expense', defaultAmount: 45000 },
  { label: 'Đổ xăng', title: 'Đổ xăng xe máy', category: 'Đi lại', type: 'expense', defaultAmount: 80000 },
  { label: 'Mua sắm', title: 'Mua sắm cá nhân', category: 'Mua sắm', type: 'expense' },
  { label: 'Đi chợ', title: 'Đi chợ thực phẩm', category: 'Ăn uống', type: 'expense' },
];

export function createEmptyAppState(profile: UserProfile = DEFAULT_PROFILE): AppState {
  return {
    transactions: [],
    categories: DEFAULT_CATEGORIES,
    goals: [],
    bills: [],
    profile,
    bankAccount: null,
  };
}

export interface VietnamBankOption {
  code: string;
  name: string;
}

export const VIETNAM_BANKS: VietnamBankOption[] = [
  { code: 'MB', name: 'MB Bank' },
  { code: 'VCB', name: 'Vietcombank' },
  { code: 'TCB', name: 'Techcombank' },
  { code: 'ACB', name: 'ACB' },
  { code: 'TPB', name: 'TPBank' },
  { code: 'VPB', name: 'VPBank' },
  { code: 'BIDV', name: 'BIDV' },
  { code: 'CTG', name: 'VietinBank' },
  { code: 'AGR', name: 'Agribank' },
  { code: 'STB', name: 'Sacombank' },
  { code: 'HDB', name: 'HDBank' },
  { code: 'VIB', name: 'VIB' },
  { code: 'OCB', name: 'OCB' },
  { code: 'MSB', name: 'MSB' },
  { code: 'SHB', name: 'SHB' },
];

export function normalizeAccountHolderName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trimStart();
}

export function validateBankAccountInput(input: {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): { valid: boolean; error?: string; cleanNumber: string; cleanHolder: string } {
  const bankName = input.bankName.trim();
  const cleanNumber = input.accountNumber.replace(/\s+/g, '');
  const cleanHolder = normalizeAccountHolderName(input.accountHolder).trim();

  if (!bankName) {
    return { valid: false, error: 'Vui lòng chọn ngân hàng nhận tiền.', cleanNumber, cleanHolder };
  }
  if (!/^\d{6,20}$/.test(cleanNumber)) {
    return {
      valid: false,
      error: 'Số tài khoản chỉ gồm chữ số (6–20 số).',
      cleanNumber,
      cleanHolder,
    };
  }
  if (cleanHolder.length < 2) {
    return {
      valid: false,
      error: 'Vui lòng nhập tên chủ tài khoản hợp lệ.',
      cleanNumber,
      cleanHolder,
    };
  }
  return { valid: true, cleanNumber, cleanHolder };
}

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'decimal',
  maximumFractionDigits: 0,
});

export function formatVND(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${vndFormatter.format(Math.abs(safeAmount))} đ`;
}

export function formatCompactVND(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  if (abs >= 1_000_000) {
    const val = abs / 1_000_000;
    return `${sign}${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1).replace('.', ',')}tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function formatSignedVND(amount: number, type: TransactionType): string {
  if (type === 'income') return `+${formatVND(amount)}`;
  return `−${formatVND(amount)}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

export function formatShortDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

export function getTodayISO(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function diffIsoDays(fromIso: string, toIso: string): number {
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromIso);
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toIso);
  if (!fromMatch || !toMatch) return 0;
  const fromUtc = Date.UTC(Number(fromMatch[1]), Number(fromMatch[2]) - 1, Number(fromMatch[3]));
  const toUtc = Date.UTC(Number(toMatch[1]), Number(toMatch[2]) - 1, Number(toMatch[3]));
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function roundUpToThousand(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.ceil(amount / 1000) * 1000;
}

export function calculateDailySavingsPlan(
  goal: Pick<
    SavingsGoal,
    'targetAmount' | 'currentAmount' | 'deadline' | 'contributedToday' | 'lastContributionDate'
  >,
  todayIso: string = getTodayISO()
): DailySavingsPlan {
  const remainingAmount = Math.max(0, goal.targetAmount - goal.currentAmount);
  const rawDays = diffIsoDays(todayIso, goal.deadline);
  const isOverdue = rawDays < 0;
  const daysRemaining = Math.max(1, rawDays);

  // Tự động reset về 0 khi sang ngày mới (00:00)
  const contributedToday =
    goal.lastContributionDate && goal.lastContributionDate !== todayIso
      ? 0
      : Math.max(0, Math.round(goal.contributedToday ?? 0));

  const isGoalCompleted = remainingAmount === 0;
  // Giữ ổn định hạn mức cần góp trong ngày dù người dùng đã góp một phần/toàn bộ hôm nay
  const remainingAtStartOfDay = Math.max(0, remainingAmount + contributedToday);
  const dailyAmount =
    remainingAtStartOfDay > 0
      ? roundUpToThousand(remainingAtStartOfDay / daysRemaining)
      : 0;

  const remainingToday = isGoalCompleted ? 0 : Math.max(0, dailyAmount - contributedToday);
  const isDoneToday =
    (dailyAmount > 0 && contributedToday >= dailyAmount) ||
    (isGoalCompleted && contributedToday > 0);

  return {
    remainingAmount,
    daysRemaining,
    dailyAmount,
    contributedToday,
    remainingToday,
    isDoneToday,
    isGoalCompleted,
    isOverdue,
  };
}

export function roundUpToHundredThousand(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.ceil(amount / 100_000) * 100_000;
}

export function addMonthsIso(baseIso: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso);
  if (!match) return baseIso;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1 + monthsToAdd;
  const day = Number(match[3]);
  const targetYear = year + Math.floor(monthIdx / 12);
  const targetMonthIdx = ((monthIdx % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);
  return `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function buildSuggestedGoals(
  monthlyIncome: number,
  todayIso: string = getTodayISO()
): SuggestedGoalItem[] {
  const safeIncome = Math.max(1_000_000, Math.round(monthlyIncome || 0));
  const emergencyTarget = Math.max(
    10_000_000,
    roundUpToHundredThousand(safeIncome * 0.6 * 3)
  );
  const laptopTarget = Math.max(
    10_000_000,
    Math.min(35_000_000, roundUpToHundredThousand(safeIncome))
  );
  const travelTarget = Math.max(
    3_000_000,
    roundUpToHundredThousand(safeIncome * 0.4)
  );

  return [
    {
      key: 'emergency',
      name: 'Quỹ dự phòng 3 tháng',
      targetAmount: emergencyTarget,
      deadline: addMonthsIso(todayIso, 12),
      note: 'Dự phòng 3 tháng chi phí thiết yếu',
      dailySplitEnabled: true,
      selected: true,
    },
    {
      key: 'laptop',
      name: 'Mua laptop / Nâng cấp thiết bị',
      targetAmount: laptopTarget,
      deadline: addMonthsIso(todayIso, 6),
      note: 'Đầu tư cho công việc và học tập',
      dailySplitEnabled: true,
      selected: true,
    },
    {
      key: 'travel',
      name: 'Du lịch nghỉ dưỡng',
      targetAmount: travelTarget,
      deadline: addMonthsIso(todayIso, 4),
      note: 'Chuyến đi thư giãn sau những tháng làm việc',
      dailySplitEnabled: true,
      selected: false,
    },
  ];
}

export function normalizeVietnamese(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function calculateSummary(transactions: Transaction[]): FinancialSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  for (const tx of transactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      incomeCount += 1;
    } else {
      totalExpense += tx.amount;
      expenseCount += 1;
    }
  }

  const expenseRatio =
    totalIncome > 0
      ? Math.min(999, Math.round((totalExpense / totalIncome) * 100))
      : totalExpense > 0
        ? 100
        : 0;

  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    incomeCount,
    expenseCount,
    expenseRatio,
  };
}

export function calculateCategoryBreakdown(
  transactions: Transaction[],
  categories: CategoryItem[]
): CategoryBreakdownItem[] {
  const spentMap = new Map<string, { amount: number; count: number }>();
  let totalExpense = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    totalExpense += tx.amount;
    const current = spentMap.get(tx.category) ?? { amount: 0, count: 0 };
    spentMap.set(tx.category, {
      amount: current.amount + tx.amount,
      count: current.count + 1,
    });
  }

  const catLookup = new Map(categories.map((c) => [c.name, c]));
  const items: CategoryBreakdownItem[] = [];

  for (const [name, data] of spentMap.entries()) {
    const meta = catLookup.get(name);
    items.push({
      name,
      amount: data.amount,
      percentage: totalExpense > 0 ? Math.round((data.amount / totalExpense) * 100) : 0,
      color: meta?.color ?? '#64748B',
      budget: meta?.budget ?? 0,
      count: data.count,
    });
  }

  return items.sort((a, b) => b.amount - a.amount);
}

export function calculateDailyCashflowTrend(
  transactions: Transaction[]
): DailyTrendPoint[] {
  const dayMap = new Map<string, { income: number; expense: number }>();

  for (const tx of transactions) {
    const entry = dayMap.get(tx.date) ?? { income: 0, expense: 0 };
    if (tx.type === 'income') {
      entry.income += tx.amount;
    } else {
      entry.expense += tx.amount;
    }
    dayMap.set(tx.date, entry);
  }

  return [...dayMap.entries()]
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, vals]) => ({
      date,
      label: formatShortDate(date),
      income: vals.income,
      expense: vals.expense,
    }));
}

export function sortTransactions(transactions: Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) => {
    const dateCompare = b.date.localeCompare(a.date);
    if (dateCompare !== 0) return dateCompare;
    return b.createdAt - a.createdAt;
  });
}

export function filterTransactions(
  transactions: Transaction[],
  filter: FilterType,
  searchQuery: string,
  advanced: AdvancedFilters = EMPTY_ADVANCED_FILTERS
): Transaction[] {
  const normalizedQuery = normalizeVietnamese(searchQuery);
  const minAmt = advanced.minAmount.trim() ? Number(advanced.minAmount) : null;
  const maxAmt = advanced.maxAmount.trim() ? Number(advanced.maxAmount) : null;

  const filtered = transactions.filter((tx) => {
    if (filter !== 'all' && tx.type !== filter) {
      return false;
    }
    if (normalizedQuery.length > 0) {
      const matchTitle = normalizeVietnamese(tx.title).includes(normalizedQuery);
      const matchNote = tx.note
        ? normalizeVietnamese(tx.note).includes(normalizedQuery)
        : false;
      const matchCategory = normalizeVietnamese(tx.category).includes(normalizedQuery);
      if (!matchTitle && !matchNote && !matchCategory) {
        return false;
      }
    }
    if (advanced.category !== 'all' && tx.category !== advanced.category) {
      return false;
    }
    if (advanced.dateFrom && tx.date < advanced.dateFrom) {
      return false;
    }
    if (advanced.dateTo && tx.date > advanced.dateTo) {
      return false;
    }
    if (minAmt !== null && Number.isFinite(minAmt) && tx.amount < minAmt) {
      return false;
    }
    if (maxAmt !== null && Number.isFinite(maxAmt) && tx.amount > maxAmt) {
      return false;
    }
    return true;
  });

  return sortTransactions(filtered);
}

export function countActiveAdvancedFilters(advanced: AdvancedFilters): number {
  let count = 0;
  if (advanced.category !== 'all') count += 1;
  if (advanced.dateFrom) count += 1;
  if (advanced.dateTo) count += 1;
  if (advanced.minAmount.trim()) count += 1;
  if (advanced.maxAmount.trim()) count += 1;
  return count;
}

export function parseAmountInput(raw: string): number {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return Number.NaN;
  const normalized = trimmed.replace(/,/g, '.');
  return Number(normalized);
}

export function validateTransactionInput(
  values: TransactionFormValues
): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!values.title || values.title.trim().length === 0) {
    errors.title = 'Vui lòng nhập tên khoản tiền.';
  } else if (values.title.trim().length > 100) {
    errors.title = 'Tên khoản tiền tối đa 100 ký tự.';
  }

  if (!values.amount || values.amount.trim().length === 0) {
    errors.amount = 'Vui lòng nhập số tiền (VNĐ).';
  } else {
    const numericAmount = parseAmountInput(values.amount);
    if (!Number.isFinite(numericAmount)) {
      errors.amount = 'Số tiền không hợp lệ. Vui lòng chỉ nhập số.';
    } else if (numericAmount < 0) {
      errors.amount = 'Số tiền không được là số âm.';
    } else if (numericAmount === 0) {
      errors.amount = 'Số tiền phải lớn hơn 0 VNĐ.';
    }
  }

  if (!values.category || !values.category.trim()) {
    errors.category = 'Vui lòng chọn danh mục hợp lệ.';
  }

  if (!values.date || !/^\d{4}-\d{2}-\d{2}$/.test(values.date)) {
    errors.date = 'Vui lòng chọn ngày tháng hợp lệ.';
  } else {
    const [y, m, d] = values.date.split('-').map(Number);
    const parsedDate = new Date(y, m - 1, d);
    if (
      parsedDate.getFullYear() !== y ||
      parsedDate.getMonth() !== m - 1 ||
      parsedDate.getDate() !== d
    ) {
      errors.date = 'Ngày tháng không tồn tại.';
    }
  }

  return errors;
}

function escapeCSVCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function transactionsToCSV(transactions: Transaction[]): string {
  const header = ['Ngày', 'Tên khoản tiền', 'Loại', 'Danh mục', 'Số tiền (VNĐ)', 'Ghi chú'];

  const rows = transactions.map((tx) => {
    const typeLabel = tx.type === 'income' ? 'Thu nhập' : 'Chi tiêu';
    const signedAmount = tx.type === 'expense' ? -tx.amount : tx.amount;
    return [
      formatDisplayDate(tx.date),
      tx.title,
      typeLabel,
      tx.category,
      signedAmount,
      tx.note ?? '',
    ]
      .map(escapeCSVCell)
      .join(',');
  });

  // UTF-8 BOM để Microsoft Excel mở tiếng Việt chính xác
  return `\uFEFF${[header.map(escapeCSVCell).join(','), ...rows].join('\r\n')}`;
}

export function evaluatePasswordStrength(password: string): {
  valid: boolean;
  score: number;
  checks: { label: string; ok: boolean }[];
} {
  const checks = [
    { label: 'Tối thiểu 8 ký tự', ok: password.length >= 8 },
    { label: 'Có chữ thường (a–z)', ok: /[a-z]/.test(password) },
    { label: 'Có chữ in hoa (A–Z)', ok: /[A-Z]/.test(password) },
    { label: 'Có số hoặc ký tự đặc biệt', ok: /[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password) },
  ];
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  else if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score = Math.min(3, score);

  return {
    valid: checks.every((c) => c.ok),
    score: Math.min(4, score),
    checks,
  };
}
