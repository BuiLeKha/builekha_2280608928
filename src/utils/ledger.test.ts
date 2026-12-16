import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_TRANSACTIONS,
  EMPTY_ADVANCED_FILTERS,
  addMonthsIso,
  buildSuggestedGoals,
  calculateCategoryBreakdown,
  calculateDailyCashflowTrend,
  calculateDailySavingsPlan,
  calculateSummary,
  diffIsoDays,
  evaluatePasswordStrength,
  filterTransactions,
  formatCompactVND,
  formatVND,
  normalizeAccountHolderName,
  roundUpToThousand,
  transactionsToCSV,
  validateBankAccountInput,
  validateTransactionInput,
} from './ledger';

test('seed dataset matches exact requested totals (18.910.000 đ, 8 tx, 10%)', () => {
  const summary = calculateSummary(DEFAULT_TRANSACTIONS);
  assert.equal(DEFAULT_TRANSACTIONS.length, 8);
  assert.equal(summary.incomeCount, 2);
  assert.equal(summary.expenseCount, 6);
  assert.equal(summary.totalIncome, 21000000);
  assert.equal(summary.totalExpense, 2090000);
  assert.equal(summary.balance, 18910000);
  assert.equal(summary.expenseRatio, 10);
});

test('calculateCategoryBreakdown aggregates expense categories sorted descending', () => {
  const breakdown = calculateCategoryBreakdown(DEFAULT_TRANSACTIONS, DEFAULT_CATEGORIES);
  assert.equal(breakdown[0].name, 'Hóa đơn');
  assert.equal(breakdown[0].amount, 950000);
  const food = breakdown.find((b) => b.name === 'Ăn uống');
  assert.ok(food);
  assert.equal(food.amount, 835000);
  assert.equal(food.count, 3);
});

test('calculateDailyCashflowTrend sorts ascending by date', () => {
  const trend = calculateDailyCashflowTrend(DEFAULT_TRANSACTIONS);
  assert.ok(trend.length >= 6);
  assert.equal(trend[0].date, '2026-12-05');
  assert.equal(trend[0].income, 18500000);
  assert.equal(trend[trend.length - 1].date, '2026-12-16');
  assert.equal(trend[trend.length - 1].expense, 30000);
});

test('validateTransactionInput enforces non-empty title and positive amount', () => {
  const emptyTitle = validateTransactionInput({
    title: '   ',
    amount: '50000',
    type: 'expense',
    category: 'Ăn uống',
    date: '2026-12-16',
    note: '',
  });
  assert.equal(emptyTitle.title, 'Vui lòng nhập tên khoản tiền.');

  const negative = validateTransactionInput({
    title: 'Ăn trưa',
    amount: '-35000',
    type: 'expense',
    category: 'Ăn uống',
    date: '2026-12-16',
    note: '',
  });
  assert.equal(negative.amount, 'Số tiền không được là số âm.');

  const ok = validateTransactionInput({
    title: 'Cà phê sáng',
    amount: '45000',
    type: 'expense',
    category: 'Ăn uống',
    date: '2026-12-16',
    note: '',
  });
  assert.deepEqual(ok, {});
});

test('filterTransactions handles advanced filters (category, date range, amount range)', () => {
  const byCategory = filterTransactions(DEFAULT_TRANSACTIONS, 'all', '', {
    ...EMPTY_ADVANCED_FILTERS,
    category: 'Ăn uống',
  });
  assert.equal(byCategory.length, 3);

  const byMinAmount = filterTransactions(DEFAULT_TRANSACTIONS, 'expense', '', {
    ...EMPTY_ADVANCED_FILTERS,
    minAmount: '500000',
  });
  assert.equal(byMinAmount.length, 2);

  const byDateRange = filterTransactions(DEFAULT_TRANSACTIONS, 'all', '', {
    ...EMPTY_ADVANCED_FILTERS,
    dateFrom: '2026-12-10',
    dateTo: '2026-12-14',
  });
  assert.equal(byDateRange.length, 4);
});

test('transactionsToCSV emits UTF-8 BOM and single-source columns without wallets', () => {
  const csv = transactionsToCSV(DEFAULT_TRANSACTIONS.slice(0, 2));
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Ăn sáng'));
  assert.ok(csv.includes('-30000'));
  assert.equal(csv.includes('Tài khoản/Ví'), false);
  assert.equal(csv.includes('Ví nhận'), false);
});

test('formatting and password strength helpers work accurately', () => {
  assert.equal(formatVND(18910000), '18.910.000 đ');
  assert.equal(formatCompactVND(2500000), '2,5tr');
  assert.equal(evaluatePasswordStrength('weak').valid, false);
  assert.equal(evaluatePasswordStrength('StrongPass1!').valid, true);
});

test('daily savings plan rounds up to nearest 1.000đ and tracks daily progress accurately', () => {
  assert.equal(roundUpToThousand(57971), 58000);
  assert.equal(roundUpToThousand(58000), 58000);
  assert.equal(roundUpToThousand(74380), 75000);
  assert.equal(diffIsoDays('2026-12-16', '2027-04-30'), 135);
  assert.equal(diffIsoDays('2026-12-16', '2027-08-15'), 242);

  // Ví dụ: thiếu 8.000.000 đ, còn 138 ngày -> ~58.000 đ/ngày
  const laptopPlan = calculateDailySavingsPlan(
    {
      targetAmount: 15000000,
      currentAmount: 7000000,
      deadline: '2027-05-03', // 138 days from 2026-12-16
      contributedToday: 0,
      lastContributionDate: '2026-12-16',
    },
    '2026-12-16'
  );
  assert.equal(laptopPlan.daysRemaining, 138);
  assert.equal(laptopPlan.dailyAmount, 58000);
  assert.equal(laptopPlan.remainingToday, 58000);
  assert.equal(laptopPlan.isDoneToday, false);

  // Sau khi góp đủ 58.000 đ hôm nay -> giữ ổn định hạn mức ngày & đánh dấu hoàn tất hôm nay
  const laptopDoneToday = calculateDailySavingsPlan(
    {
      targetAmount: 15000000,
      currentAmount: 7058000,
      deadline: '2027-05-03',
      contributedToday: 58000,
      lastContributionDate: '2026-12-16',
    },
    '2026-12-16'
  );
  assert.equal(laptopDoneToday.dailyAmount, 58000);
  assert.equal(laptopDoneToday.remainingToday, 0);
  assert.equal(laptopDoneToday.isDoneToday, true);

  // Sang ngày mới (00:00) -> tự động reset trạng thái góp hôm nay về 0
  const laptopNextDay = calculateDailySavingsPlan(
    {
      targetAmount: 15000000,
      currentAmount: 7058000,
      deadline: '2027-05-03',
      contributedToday: 58000,
      lastContributionDate: '2026-12-16',
    },
    '2026-12-17'
  );
  assert.equal(laptopNextDay.contributedToday, 0);
  assert.equal(laptopNextDay.isDoneToday, false);
  assert.equal(laptopNextDay.daysRemaining, 137);
  assert.equal(laptopNextDay.dailyAmount, 58000);

  // Quỹ dự phòng: thiếu 18.000.000 đ, hạn 15/08/2027 (242 ngày) -> làm tròn lên 75.000 đ
  const emergencyPlan = calculateDailySavingsPlan(
    {
      targetAmount: 30000000,
      currentAmount: 12000000,
      deadline: '2027-08-15',
      contributedToday: 0,
    },
    '2026-12-16'
  );
  assert.equal(emergencyPlan.daysRemaining, 242);
  assert.equal(emergencyPlan.dailyAmount, 75000);

  // Mục tiêu quá hạn hoặc đã hoàn thành không chia cho 0
  const overduePlan = calculateDailySavingsPlan(
    {
      targetAmount: 1000000,
      currentAmount: 500000,
      deadline: '2026-12-10',
      contributedToday: 0,
    },
    '2026-12-16'
  );
  assert.equal(overduePlan.isOverdue, true);
  assert.equal(overduePlan.daysRemaining, 1);
  assert.equal(overduePlan.dailyAmount, 500000);
});

test('buildSuggestedGoals scales realistically with income and clamps month dates', () => {
  assert.equal(addMonthsIso('2026-12-16', 6), '2027-06-16');
  assert.equal(addMonthsIso('2026-08-31', 6), '2027-02-28');

  const goals = buildSuggestedGoals(15_000_000, '2026-12-16');
  assert.equal(goals.length, 3);
  assert.equal(goals[0].name, 'Quỹ dự phòng 3 tháng');
  assert.equal(goals[0].targetAmount, 27_000_000);
  assert.equal(goals[0].dailySplitEnabled, true);
  assert.equal(goals[0].selected, true);

  assert.equal(goals[1].targetAmount, 15_000_000);
  assert.equal(goals[1].deadline, '2027-06-16');

  assert.equal(goals[2].targetAmount, 6_000_000);
  assert.equal(goals[2].deadline, '2027-04-16');
  assert.equal(goals[2].selected, false);
});

test('normalizeAccountHolderName strips accents and uppercases accurately', () => {
  assert.equal(normalizeAccountHolderName('Bùi Lê Kha'), 'BUI LE KHA');
  assert.equal(normalizeAccountHolderName('  Đặng Minh Đức 123 '), 'DANG MINH DUC ');
  assert.equal(normalizeAccountHolderName('Nguyễn Thị Ánh Tuyết').trim(), 'NGUYEN THI ANH TUYET');

  const badNumber = validateBankAccountInput({
    bankName: 'MB Bank',
    accountNumber: '12ab',
    accountHolder: 'Bùi Lê Kha',
  });
  assert.equal(badNumber.valid, false);

  const ok = validateBankAccountInput({
    bankName: 'MB Bank',
    accountNumber: '0987 654 321',
    accountHolder: 'Bùi Lê Kha',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.cleanNumber, '0987654321');
  assert.equal(ok.cleanHolder, 'BUI LE KHA');
});
