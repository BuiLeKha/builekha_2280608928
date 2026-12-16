import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Menu, Plus } from 'lucide-react';
import { AnalyticsCharts } from './components/AnalyticsCharts';
import { AuthScreen } from './components/AuthScreen';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { DashboardWidgets } from './components/DashboardWidgets';
import { KpiStrip } from './components/KpiStrip';
import { OnboardingWizard } from './components/OnboardingWizard';
import {
  BudgetsView,
  CategoriesView,
  GoalsView,
  ReportsView,
  SettingsView,
} from './components/SecondaryViews';
import { Sidebar } from './components/Sidebar';
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { TransactionForm } from './components/TransactionForm';
import { TransactionList } from './components/TransactionList';
import { WithdrawGoalModal } from './components/WithdrawGoalModal';
import type {
  AdvancedFilters,
  AppState,
  AuthUser,
  BankAccount,
  BillReminder,
  CategoryItem,
  FilterType,
  NavSection,
  SavingsGoal,
  Transaction,
  TransactionType,
  UserProfile,
} from './types/expense';
import { ApiError, apiFetch, setOnSessionExpired } from './utils/api';
import {
  EMPTY_ADVANCED_FILTERS,
  calculateCategoryBreakdown,
  calculateDailyCashflowTrend,
  calculateSummary,
  createEmptyAppState,
  filterTransactions,
  getTodayISO,
  transactionsToCSV,
} from './utils/ledger';

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Tổng quan tài chính',
    subtitle: 'Theo dõi số dư, thu chi, ngân sách và mục tiêu tích lũy của riêng bạn.',
  },
  transactions: {
    title: 'Giao dịch',
    subtitle: 'Tìm kiếm, lọc nâng cao, chỉnh sửa và xuất báo cáo giao dịch.',
  },
  budgets: {
    title: 'Ngân sách',
    subtitle: 'Quản lý hạn mức chi tiêu tháng và cảnh báo theo từng danh mục.',
  },
  reports: {
    title: 'Báo cáo',
    subtitle: 'Phân tích chi tiết cơ cấu chi tiêu và biến động dòng tiền.',
  },
  goals: {
    title: 'Mục tiêu tiết kiệm',
    subtitle: 'Thiết lập và theo dõi tiến độ các khoản tích lũy quan trọng.',
  },
  categories: {
    title: 'Danh mục',
    subtitle: 'Tùy chỉnh nhóm thu nhập và chi tiêu phù hợp với thói quen cá nhân.',
  },
  settings: {
    title: 'Cài đặt & Bảo mật',
    subtitle: 'Quản lý hồ sơ, mật khẩu, xác thực 2 yếu tố và phiên đăng nhập.',
  },
};

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [state, setState] = useState<AppState>(() => createEmptyAppState());

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [filter, setFilter] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [advancedFilters, setAdvancedFilters] = useState<AdvancedFilters>(
    EMPTY_ADVANCED_FILTERS
  );

  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);
  const [detailTransaction, setDetailTransaction] =
    useState<Transaction | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);
  const [withdrawGoal, setWithdrawGoal] = useState<SavingsGoal | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [todayIso, setTodayIso] = useState<string>(() => getTodayISO());

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  // Tự động reset trạng thái góp hàng ngày khi đồng hồ qua 00:00 (giờ Việt Nam)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextToday = getTodayISO();
      setTodayIso((prev) => (prev === nextToday ? prev : nextToday));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const showNotice = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setNotice({ text, tone });
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3500);
  }, []);

  const clearSensitiveState = useCallback(() => {
    setAuthUser(null);
    setState(createEmptyAppState());
    setEditingTransaction(null);
    setDetailTransaction(null);
    setPendingDelete(null);
    setWithdrawGoal(null);
    setFilter('all');
    setSearchQuery('');
    setAdvancedFilters(EMPTY_ADVANCED_FILTERS);
    setActiveSection('overview');
  }, []);

  const loadWorkspace = useCallback(async () => {
    const ws = await apiFetch<AppState & { user: AuthUser }>('/api/workspace');
    setAuthUser(ws.user);
    setState({
      transactions: ws.transactions,
      categories: ws.categories,
      goals: ws.goals,
      bills: ws.bills,
      profile: ws.profile,
      bankAccount: ws.bankAccount ?? null,
    });
  }, []);

  // Kiểm tra phiên đăng nhập localStorage khi mở ứng dụng
  useEffect(() => {
    setOnSessionExpired(() => {
      clearSensitiveState();
    });

    let active = true;
    (async () => {
      try {
        await apiFetch<{ user: AuthUser }>('/api/auth/me', { skipAuthRefresh: true });
        if (!active) return;
        await loadWorkspace();
      } catch {
        try {
          await apiFetch<{ user: AuthUser }>('/api/auth/refresh', {
            method: 'POST',
            skipAuthRefresh: true,
          });
          if (!active) return;
          await loadWorkspace();
        } catch {
          if (active) clearSensitiveState();
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    })();

    return () => {
      active = false;
      setOnSessionExpired(null);
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [clearSensitiveState, loadWorkspace]);

  const handleAuthenticated = useCallback(
    async (user: AuthUser) => {
      setAuthUser(user);
      try {
        await loadWorkspace();
      } catch {
        showNotice('Không thể tải dữ liệu tài khoản. Vui lòng thử lại.', 'err');
      }
    },
    [loadWorkspace, showNotice]
  );

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRefresh: true });
    } catch {
      // Vẫn xóa sạch dữ liệu nhạy cảm phía giao diện
    } finally {
      clearSensitiveState();
    }
  }, [clearSensitiveState]);

  const summary = useMemo(
    () => calculateSummary(state.transactions),
    [state.transactions]
  );

  const categoryBreakdown = useMemo(
    () => calculateCategoryBreakdown(state.transactions, state.categories),
    [state.transactions, state.categories]
  );

  const dailyTrend = useMemo(
    () => calculateDailyCashflowTrend(state.transactions),
    [state.transactions]
  );

  const visibleTransactions = useMemo(
    () =>
      filterTransactions(
        state.transactions,
        filter,
        searchQuery,
        advancedFilters
      ),
    [state.transactions, filter, searchQuery, advancedFilters]
  );

  const filterCounts = useMemo(
    () => ({
      all: state.transactions.length,
      income: summary.incomeCount,
      expense: summary.expenseCount,
    }),
    [state.transactions.length, summary]
  );

  const focusAddForm = useCallback(() => {
    setEditingTransaction(null);
    if (activeSection !== 'overview' && activeSection !== 'transactions') {
      setActiveSection('overview');
    }
    window.requestAnimationFrame(() => {
      titleInputRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      titleInputRef.current?.focus();
    });
  }, [activeSection]);

  const handleFormSubmit = useCallback(
    async (payload: {
      title: string;
      amount: number;
      type: TransactionType;
      category: string;
      date: string;
      note?: string;
      receiptName?: string;
      receiptDataUrl?: string;
    }): Promise<boolean> => {
      try {
        if (editingTransaction) {
          const res = await apiFetch<{ transaction: Transaction }>(
            `/api/transactions/${encodeURIComponent(editingTransaction.id)}`,
            { method: 'PUT', body: JSON.stringify(payload) }
          );
          setState((prev) => ({
            ...prev,
            transactions: prev.transactions.map((tx) =>
              tx.id === editingTransaction.id ? res.transaction : tx
            ),
          }));
          setEditingTransaction(null);
          showNotice(`Đã cập nhật “${payload.title}”.`);
        } else {
          const res = await apiFetch<{ transaction: Transaction }>(
            '/api/transactions',
            { method: 'POST', body: JSON.stringify(payload) }
          );
          setState((prev) => ({
            ...prev,
            transactions: [res.transaction, ...prev.transactions],
          }));
          showNotice(`Đã thêm “${payload.title}”.`);
        }
        return true;
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể lưu giao dịch.',
          'err'
        );
        return false;
      }
    },
    [editingTransaction, showNotice]
  );

  const handleEdit = useCallback(
    (transaction: Transaction) => {
      setEditingTransaction(transaction);
      if (activeSection !== 'overview' && activeSection !== 'transactions') {
        setActiveSection('overview');
      }
      window.requestAnimationFrame(() => {
        titleInputRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        titleInputRef.current?.focus();
      });
    },
    [activeSection]
  );

  const handleConfirmDelete = useCallback(
    async (id: string) => {
      const target = state.transactions.find((tx) => tx.id === id);
      try {
        await apiFetch(`/api/transactions/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        setState((prev) => ({
          ...prev,
          transactions: prev.transactions.filter((tx) => tx.id !== id),
        }));
        if (editingTransaction?.id === id) {
          setEditingTransaction(null);
        }
        setPendingDelete(null);
        if (target) {
          showNotice(`Đã xóa “${target.title}”.`);
        }
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể xóa giao dịch.',
          'err'
        );
      }
    },
    [state.transactions, editingTransaction, showNotice]
  );

  const handleExportCSV = useCallback(() => {
    const csvContent = transactionsToCSV(visibleTransactions);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `so-chi-tieu-${getTodayISO()}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    showNotice(`Đã xuất ${visibleTransactions.length} giao dịch ra tệp CSV.`);
  }, [visibleTransactions, showNotice]);

  const handleMarkBillPaid = useCallback(
    async (bill: BillReminder) => {
      try {
        const res = await apiFetch<{ transaction: Transaction }>(
          `/api/bills/${encodeURIComponent(bill.id)}/pay`,
          { method: 'POST' }
        );
        setState((prev) => ({
          ...prev,
          bills: prev.bills.map((b) =>
            b.id === bill.id ? { ...b, paid: true } : b
          ),
          transactions: [res.transaction, ...prev.transactions],
        }));
        showNotice(`Đã thanh toán và ghi nhận “${bill.title}”.`);
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể thanh toán hóa đơn.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleUpdateTotalBudget = useCallback(
    async (amount: number) => {
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, monthlyBudgetTotal: amount },
      }));
      try {
        await apiFetch('/api/profile', {
          method: 'PUT',
          body: JSON.stringify({
            name: state.profile.name,
            email: state.profile.email,
            monthlyBudgetTotal: amount,
          }),
        });
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể cập nhật ngân sách.',
          'err'
        );
      }
    },
    [state.profile.email, state.profile.name, showNotice]
  );

  const handleUpdateCategoryBudget = useCallback(
    async (categoryId: string, amount: number) => {
      setState((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === categoryId ? { ...c, budget: amount } : c
        ),
      }));
      try {
        await apiFetch(`/api/categories/${encodeURIComponent(categoryId)}/budget`, {
          method: 'PATCH',
          body: JSON.stringify({ budget: amount }),
        });
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể lưu hạn mức danh mục.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleAddGoal = useCallback(
    async (goal: Omit<SavingsGoal, 'id'>) => {
      try {
        const res = await apiFetch<{ goal: SavingsGoal }>('/api/goals', {
          method: 'POST',
          body: JSON.stringify(goal),
        });
        setState((prev) => ({ ...prev, goals: [...prev.goals, res.goal] }));
        showNotice(`Đã thêm mục tiêu “${goal.name}”.`);
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể thêm mục tiêu.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleUpdateGoal = useCallback(
    async (goalId: string, patch: Partial<Omit<SavingsGoal, 'id'>>) => {
      try {
        const res = await apiFetch<{ goal: SavingsGoal }>(
          `/api/goals/${encodeURIComponent(goalId)}`,
          { method: 'PATCH', body: JSON.stringify(patch) }
        );
        setState((prev) => ({
          ...prev,
          goals: prev.goals.map((g) => (g.id === goalId ? res.goal : g)),
        }));
        showNotice('Đã cập nhật mục tiêu tiết kiệm.');
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể cập nhật mục tiêu.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleContributeGoal = useCallback(
    async (
      goalId: string,
      amount: number,
      options?: { isDailyQuick?: boolean }
    ) => {
      try {
        const currentToday = getTodayISO();
        const res = await apiFetch<{
          currentAmount: number;
          goal?: SavingsGoal;
          transaction?: Transaction;
        }>(`/api/goals/${encodeURIComponent(goalId)}/contribute`, {
          method: 'POST',
          body: JSON.stringify({
            amount,
            date: currentToday,
            isDailyQuick: Boolean(options?.isDailyQuick),
          }),
        });
        setTodayIso(currentToday);
        setState((prev) => {
          const hasSavingsCat = prev.categories.some(
            (c) => c.type === 'expense' && c.name === 'Tiết kiệm'
          );
          const nextCategories = hasSavingsCat
            ? prev.categories
            : [
                ...prev.categories,
                {
                  id: 'cat-savings-auto',
                  name: 'Tiết kiệm',
                  type: 'expense' as const,
                  color: '#007766',
                  budget: 0,
                },
              ];
          return {
            ...prev,
            categories: nextCategories,
            goals: prev.goals.map((g) =>
              g.id === goalId
                ? res.goal ?? {
                    ...g,
                    currentAmount: res.currentAmount,
                    contributedToday:
                      (g.lastContributionDate === currentToday
                        ? g.contributedToday ?? 0
                        : 0) + amount,
                    lastContributionDate: currentToday,
                  }
                : g
            ),
            transactions: res.transaction
              ? [res.transaction, ...prev.transactions]
              : prev.transactions,
          };
        });
        showNotice(
          options?.isDailyQuick
            ? 'Đã góp quỹ tiết kiệm hôm nay và ghi nhận giao dịch.'
            : 'Đã cộng tiền mục tiêu và ghi nhận giao dịch.'
        );
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể nạp tiền vào mục tiêu.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleDeleteGoal = useCallback(
    async (goalId: string) => {
      try {
        await apiFetch(`/api/goals/${encodeURIComponent(goalId)}`, {
          method: 'DELETE',
        });
        setState((prev) => ({
          ...prev,
          goals: prev.goals.filter((g) => g.id !== goalId),
        }));
        showNotice('Đã xóa mục tiêu tiết kiệm.');
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể xóa mục tiêu.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleSaveBankAccount = useCallback(
    async (payload: {
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountHolder: string;
    }): Promise<boolean> => {
      try {
        const res = await apiFetch<{ bankAccount: BankAccount }>('/api/bank-account', {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setState((prev) => ({ ...prev, bankAccount: res.bankAccount }));
        showNotice('Đã lưu tài khoản ngân hàng mặc định.');
        return true;
      } catch (err) {
        showNotice(
          err instanceof ApiError
            ? err.message
            : 'Không thể lưu tài khoản ngân hàng.',
          'err'
        );
        return false;
      }
    },
    [showNotice]
  );

  const handleDeleteBankAccount = useCallback(async (): Promise<boolean> => {
    try {
      await apiFetch('/api/bank-account', { method: 'DELETE' });
      setState((prev) => ({ ...prev, bankAccount: null }));
      showNotice('Đã gỡ liên kết tài khoản ngân hàng.');
      return true;
    } catch (err) {
      showNotice(
        err instanceof ApiError
          ? err.message
          : 'Không thể gỡ liên kết tài khoản ngân hàng.',
        'err'
      );
      return false;
    }
  }, [showNotice]);

  const handleWithdrawGoal = useCallback(
    async (payload: {
      goalId: string;
      amount: number;
      reason?: string;
      bankAccount: {
        bankCode: string;
        bankName: string;
        accountNumber: string;
        accountHolder: string;
      };
      saveBankAccount: boolean;
    }): Promise<boolean> => {
      try {
        const currentToday = getTodayISO();
        const res = await apiFetch<{
          goal: SavingsGoal;
          transaction: Transaction;
          bankAccount: BankAccount | null;
          message: string;
        }>(`/api/goals/${encodeURIComponent(payload.goalId)}/withdraw`, {
          method: 'POST',
          body: JSON.stringify({
            amount: payload.amount,
            reason: payload.reason,
            date: currentToday,
            bankAccount: payload.bankAccount,
            saveBankAccount: payload.saveBankAccount,
          }),
        });
        setState((prev) => {
          const hasSavingsIncomeCat = prev.categories.some(
            (c) => c.type === 'income' && c.name === 'Tiết kiệm'
          );
          const nextCategories = hasSavingsIncomeCat
            ? prev.categories
            : [
                ...prev.categories,
                {
                  id: 'cat-savings-income-auto',
                  name: 'Tiết kiệm',
                  type: 'income' as const,
                  color: '#007766',
                  budget: 0,
                },
              ];
          return {
            ...prev,
            categories: nextCategories,
            bankAccount: payload.saveBankAccount ? res.bankAccount : prev.bankAccount,
            goals: prev.goals.map((g) => (g.id === payload.goalId ? res.goal : g)),
            transactions: [res.transaction, ...prev.transactions],
          };
        });
        showNotice(res.message);
        return true;
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể rút tiền từ mục tiêu.',
          'err'
        );
        return false;
      }
    },
    [showNotice]
  );

  const handleAddCategory = useCallback(
    async (cat: Omit<CategoryItem, 'id'>) => {
      try {
        const res = await apiFetch<{ category: CategoryItem }>('/api/categories', {
          method: 'POST',
          body: JSON.stringify(cat),
        });
        setState((prev) => ({
          ...prev,
          categories: [...prev.categories, res.category],
        }));
        showNotice(`Đã thêm danh mục “${cat.name}”.`);
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể thêm danh mục.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleDeleteCategory = useCallback(
    async (id: string) => {
      try {
        await apiFetch(`/api/categories/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        setState((prev) => ({
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
        }));
        showNotice('Đã xóa danh mục.');
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể xóa danh mục.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleUpdateProfile = useCallback(
    async (profile: UserProfile) => {
      try {
        const res = await apiFetch<{ profile: UserProfile; user: AuthUser }>(
          '/api/profile',
          { method: 'PUT', body: JSON.stringify(profile) }
        );
        setState((prev) => ({ ...prev, profile: res.profile }));
        setAuthUser(res.user);
        showNotice('Đã cập nhật thông tin người dùng.');
      } catch (err) {
        showNotice(
          err instanceof ApiError ? err.message : 'Không thể lưu hồ sơ.',
          'err'
        );
      }
    },
    [showNotice]
  );

  const handleResetSampleData = useCallback(async () => {
    try {
      const ws = await apiFetch<AppState & { user: AuthUser }>(
        '/api/workspace/reset-sample',
        { method: 'POST' }
      );
      setAuthUser(ws.user);
      setState({
        transactions: ws.transactions,
        categories: ws.categories,
        goals: ws.goals,
        bills: ws.bills,
        profile: ws.profile,
        bankAccount: ws.bankAccount ?? null,
      });
      setEditingTransaction(null);
      setFilter('all');
      setSearchQuery('');
      setAdvancedFilters(EMPTY_ADVANCED_FILTERS);
      showNotice('Đã khôi phục bộ dữ liệu mẫu ban đầu.');
    } catch (err) {
      showNotice(
        err instanceof ApiError ? err.message : 'Không thể khôi phục dữ liệu mẫu.',
        'err'
      );
    }
  }, [showNotice]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="w-7 h-7 rounded-full border-2 border-slate-300 border-t-teal-700 animate-spin" />
          <p className="text-sm font-medium">Đang kiểm tra phiên đăng nhập...</p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  if (!authUser.onboardingCompleted) {
    return (
      <OnboardingWizard
        user={authUser}
        onComplete={(ws) => {
          setAuthUser(ws.user);
          setState({
            transactions: ws.transactions,
            categories: ws.categories,
            goals: ws.goals,
            bills: ws.bills,
            profile: ws.profile,
            bankAccount: ws.bankAccount ?? null,
          });
          setActiveSection('overview');
          showNotice('Chào mừng bạn! Không gian quản lý chi tiêu đã sẵn sàng.');
        }}
        onLogout={handleLogout}
      />
    );
  }

  const currentMeta = SECTION_META[activeSection];

  return (
    <div className="min-h-screen flex bg-[#F6F7F9]">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        profile={state.profile}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Mở menu điều hướng"
                className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {currentMeta.title}
              </h1>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {notice && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`hidden md:inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border ${
                    notice.tone === 'err'
                      ? 'text-red-800 bg-red-50 border-red-200'
                      : 'text-teal-800 bg-teal-50 border-teal-200/80'
                  }`}
                >
                  {notice.tone === 'err' ? (
                    <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Check aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{notice.text}</span>
                </div>
              )}

              <button
                type="button"
                onClick={focusAddForm}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus aria-hidden="true" className="w-4 h-4" />
                <span>Thêm giao dịch</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-7 py-5 space-y-5">
          {notice && (
            <div
              role="status"
              aria-live="polite"
              className={`md:hidden inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border ${
                notice.tone === 'err'
                  ? 'text-red-800 bg-red-50 border-red-200'
                  : 'text-teal-800 bg-teal-50 border-teal-200/80'
              }`}
            >
              {notice.tone === 'err' ? (
                <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Check aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          <p className="text-sm text-slate-600 -mt-1">{currentMeta.subtitle}</p>

          {activeSection === 'overview' && (
            <>
              <KpiStrip
                summary={summary}
                monthlyBudgetTotal={state.profile.monthlyBudgetTotal}
                primaryGoal={state.goals[0] ?? null}
                onOpenBudgets={() => setActiveSection('budgets')}
                onOpenGoals={() => setActiveSection('goals')}
              />

              <AnalyticsCharts
                categoryBreakdown={categoryBreakdown}
                dailyTrend={dailyTrend}
                totalExpense={summary.totalExpense}
              />

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className="xl:col-span-4">
                  <TransactionForm
                    editingTransaction={editingTransaction}
                    categories={state.categories}
                    onSubmit={handleFormSubmit}
                    onCancelEdit={() => setEditingTransaction(null)}
                    titleInputRef={titleInputRef}
                  />
                </div>

                <div className="xl:col-span-8">
                  <TransactionList
                    transactions={visibleTransactions}
                    totalCount={state.transactions.length}
                    categories={state.categories}
                    filter={filter}
                    onFilterChange={setFilter}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    advancedFilters={advancedFilters}
                    onAdvancedFiltersChange={setAdvancedFilters}
                    onExportCSV={handleExportCSV}
                    editingId={editingTransaction?.id ?? null}
                    onEdit={handleEdit}
                    onViewDetail={setDetailTransaction}
                    onRequestDelete={setPendingDelete}
                    onFocusAddForm={focusAddForm}
                    counts={filterCounts}
                  />
                </div>
              </div>

              <DashboardWidgets
                categories={state.categories}
                transactions={state.transactions}
                bills={state.bills}
                goals={state.goals}
                todayIso={todayIso}
                summary={summary}
                monthlyBudgetTotal={state.profile.monthlyBudgetTotal}
                onMarkBillPaid={handleMarkBillPaid}
                onQuickContributeGoal={(goalId, amount) =>
                  handleContributeGoal(goalId, amount, { isDailyQuick: true })
                }
                onOpenBudgets={() => setActiveSection('budgets')}
                onOpenReports={() => setActiveSection('reports')}
                onOpenGoals={() => setActiveSection('goals')}
              />
            </>
          )}

          {activeSection === 'transactions' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-4 xl:sticky xl:top-20">
                <TransactionForm
                  editingTransaction={editingTransaction}
                  categories={state.categories}
                  onSubmit={handleFormSubmit}
                  onCancelEdit={() => setEditingTransaction(null)}
                  titleInputRef={titleInputRef}
                />
              </div>
              <div className="xl:col-span-8">
                <TransactionList
                  transactions={visibleTransactions}
                  totalCount={state.transactions.length}
                  categories={state.categories}
                  filter={filter}
                  onFilterChange={setFilter}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  advancedFilters={advancedFilters}
                  onAdvancedFiltersChange={setAdvancedFilters}
                  onExportCSV={handleExportCSV}
                  editingId={editingTransaction?.id ?? null}
                  onEdit={handleEdit}
                  onViewDetail={setDetailTransaction}
                  onRequestDelete={setPendingDelete}
                  onFocusAddForm={focusAddForm}
                  counts={filterCounts}
                />
              </div>
            </div>
          )}

          {activeSection === 'budgets' && (
            <BudgetsView
              categories={state.categories}
              transactions={state.transactions}
              monthlyBudgetTotal={state.profile.monthlyBudgetTotal}
              onUpdateTotalBudget={handleUpdateTotalBudget}
              onUpdateCategoryBudget={handleUpdateCategoryBudget}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              summary={summary}
              categoryBreakdown={categoryBreakdown}
              dailyTrend={dailyTrend}
            />
          )}

          {activeSection === 'goals' && (
            <GoalsView
              goals={state.goals}
              todayIso={todayIso}
              onAddGoal={handleAddGoal}
              onUpdateGoal={handleUpdateGoal}
              onContributeGoal={handleContributeGoal}
              onRequestWithdraw={setWithdrawGoal}
              onDeleteGoal={handleDeleteGoal}
            />
          )}

          {activeSection === 'categories' && (
            <CategoriesView
              categories={state.categories}
              onAddCategory={handleAddCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              profile={state.profile}
              authUser={authUser}
              bankAccount={state.bankAccount}
              onUpdateProfile={handleUpdateProfile}
              onSaveBankAccount={handleSaveBankAccount}
              onDeleteBankAccount={handleDeleteBankAccount}
              onUserUpdated={setAuthUser}
              onResetSampleData={handleResetSampleData}
              onExportCSV={handleExportCSV}
              onLogout={handleLogout}
            />
          )}
        </main>

        <footer className="border-t border-slate-200/70 bg-white/60 mt-4">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>Sổ Chi Tiêu — Quản lý Chi tiêu Cá nhân</span>
            <span>Dữ liệu lưu trên trình duyệt và phân tách theo từng tài khoản.</span>
          </div>
        </footer>
      </div>

      <TransactionDetailModal
        transaction={detailTransaction}
        onClose={() => setDetailTransaction(null)}
        onEdit={handleEdit}
        onRequestDelete={setPendingDelete}
      />

      <ConfirmDeleteModal
        transaction={pendingDelete}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      <WithdrawGoalModal
        goal={withdrawGoal}
        bankAccount={state.bankAccount}
        onClose={() => setWithdrawGoal(null)}
        onConfirmWithdraw={handleWithdrawGoal}
      />
    </div>
  );
}
