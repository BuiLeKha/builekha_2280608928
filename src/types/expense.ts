export type TransactionType = 'income' | 'expense';

export type FilterType = 'all' | 'income' | 'expense';

export type NavSection =
  | 'overview'
  | 'transactions'
  | 'budgets'
  | 'reports'
  | 'goals'
  | 'categories'
  | 'settings';

export interface CategoryItem {
  id: string;
  name: string;
  type: 'expense' | 'income';
  color: string;
  budget?: number; // Hạn mức tháng (VNĐ) cho danh mục chi tiêu
}

export interface Transaction {
  id: string;
  title: string;
  amount: number;
  type: TransactionType;
  category: string;
  date: string; // YYYY-MM-DD
  note?: string;
  receiptName?: string;
  receiptDataUrl?: string;
  createdAt: number;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string; // YYYY-MM-DD
  note?: string;
  dailySplitEnabled?: boolean;
  contributedToday?: number;
  lastContributionDate?: string; // YYYY-MM-DD
}

export interface DailySavingsPlan {
  remainingAmount: number;
  daysRemaining: number;
  dailyAmount: number;
  contributedToday: number;
  remainingToday: number;
  isDoneToday: boolean;
  isGoalCompleted: boolean;
  isOverdue: boolean;
}

export interface BillReminder {
  id: string;
  title: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  category: string;
  paid: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  monthlyBudgetTotal: number;
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  name: string;
  monthlyBudgetTotal: number;
  totpEnabled: boolean;
  onboardingCompleted: boolean;
  createdAt: number;
}

export interface SuggestedGoalItem {
  key: string;
  name: string;
  targetAmount: number;
  deadline: string; // YYYY-MM-DD
  note: string;
  dailySplitEnabled: boolean;
  selected: boolean;
}

export interface SessionInfo {
  id: string;
  userAgent: string;
  ip: string;
  rememberMe: boolean;
  expiresAt: number;
  createdAt: number;
  lastUsedAt: number;
  isCurrent: boolean;
}

export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}

export interface BankAccount {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  updatedAt: number;
}

export interface AppState {
  transactions: Transaction[];
  categories: CategoryItem[];
  goals: SavingsGoal[];
  bills: BillReminder[];
  profile: UserProfile;
  bankAccount: BankAccount | null;
}

export interface TransactionFormValues {
  title: string;
  amount: string;
  type: TransactionType;
  category: string;
  date: string;
  note: string;
  receiptName?: string;
  receiptDataUrl?: string;
}

export interface ValidationErrors {
  title?: string;
  amount?: string;
  category?: string;
  date?: string;
}

export interface AdvancedFilters {
  category: string; // 'all' hoặc tên danh mục
  dateFrom: string;
  dateTo: string;
  minAmount: string;
  maxAmount: string;
}

export interface FinancialSummary {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  incomeCount: number;
  expenseCount: number;
  expenseRatio: number;
}

export interface CategoryBreakdownItem {
  name: string;
  amount: number;
  percentage: number;
  color: string;
  budget: number;
  count: number;
}

export interface DailyTrendPoint {
  date: string;
  label: string;
  income: number;
  expense: number;
}

export interface QuickPickPreset {
  label: string;
  title: string;
  category: string;
  type: 'expense' | 'income';
  defaultAmount?: number;
}
