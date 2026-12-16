import { useState } from 'react';
import {
  ChevronDown,
  Download,
  Eye,
  Paperclip,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdvancedFilters,
  CategoryItem,
  FilterType,
  Transaction,
} from '../types/expense';
import {
  EMPTY_ADVANCED_FILTERS,
  countActiveAdvancedFilters,
  formatDisplayDate,
  formatSignedVND,
  formatVND,
} from '../utils/ledger';

interface TransactionListProps {
  transactions: Transaction[];
  totalCount: number;
  categories: CategoryItem[];
  filter: FilterType;
  onFilterChange: (nextFilter: FilterType) => void;
  searchQuery: string;
  onSearchChange: (nextQuery: string) => void;
  advancedFilters: AdvancedFilters;
  onAdvancedFiltersChange: (next: AdvancedFilters) => void;
  onExportCSV: () => void;
  editingId: string | null;
  onEdit: (transaction: Transaction) => void;
  onViewDetail: (transaction: Transaction) => void;
  onRequestDelete: (transaction: Transaction) => void;
  onFocusAddForm: () => void;
  counts: {
    all: number;
    income: number;
    expense: number;
  };
  limitRows?: number;
  onViewAll?: () => void;
}

const FILTER_OPTIONS: { id: FilterType; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'income', label: 'Thu' },
  { id: 'expense', label: 'Chi' },
];

export function TransactionList({
  transactions,
  totalCount,
  categories,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  advancedFilters,
  onAdvancedFiltersChange,
  onExportCSV,
  editingId,
  onEdit,
  onViewDetail,
  onRequestDelete,
  onFocusAddForm,
  counts,
  limitRows,
  onViewAll,
}: TransactionListProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const activeAdvancedCount = countActiveAdvancedFilters(advancedFilters);
  const isFiltered =
    filter !== 'all' || searchQuery.trim().length > 0 || activeAdvancedCount > 0;

  const filteredNet = transactions.reduce((acc, tx) => {
    return tx.type === 'income' ? acc + tx.amount : acc - tx.amount;
  }, 0);

  const displayedRows = limitRows
    ? transactions.slice(0, limitRows)
    : transactions;

  const allCategoryNames = Array.from(new Set(categories.map((c) => c.name)));

  function resetAllFilters() {
    onFilterChange('all');
    onSearchChange('');
    onAdvancedFiltersChange(EMPTY_ADVANCED_FILTERS);
  }

  return (
    <section
      aria-labelledby="transaction-list-heading"
      className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="px-5 py-4 border-b border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="transaction-list-heading"
              className="text-[15px] font-semibold text-slate-900"
            >
              Lịch sử giao dịch
            </h2>
            {totalCount > 0 && (
              <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                {isFiltered
                  ? `Hiển thị ${transactions.length}/${totalCount} · Chênh lệch ${filteredNet < 0 ? '−' : filteredNet > 0 ? '+' : ''}${formatVND(filteredNet)}`
                  : `${totalCount} giao dịch đã ghi nhận`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              aria-expanded={showAdvanced}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showAdvanced || activeAdvancedCount > 0
                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal aria-hidden="true" className="w-3.5 h-3.5" />
              <span>
                Lọc nâng cao
                {activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onExportCSV}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Xuất Excel/CSV</span>
            </button>
          </div>
        </div>

        {/* Search & Quick Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <label htmlFor="tx-search" className="sr-only">
              Tìm kiếm giao dịch theo tên
            </label>
            <input
              id="tx-search"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm theo tên khoản tiền, ghi chú..."
              className="w-full min-h-[38px] pl-9 pr-8 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:bg-white rounded-lg transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Lọc theo loại giao dịch"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
          >
            {FILTER_OPTIONS.map((option) => {
              const isActive = filter === option.id;
              const count = counts[option.id];
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => onFilterChange(option.id)}
                  aria-pressed={isActive}
                  className={`flex-1 sm:flex-initial min-h-[30px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label}{' '}
                  <span className="tabular-nums text-[11px] text-slate-400">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Expandable Advanced Filter Drawer */}
        {showAdvanced && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="adv-category"
                className="block text-[11px] font-medium text-slate-600 mb-1"
              >
                Danh mục
              </label>
              <div className="relative">
                <select
                  id="adv-category"
                  value={advancedFilters.category}
                  onChange={(e) =>
                    onAdvancedFiltersChange({
                      ...advancedFilters,
                      category: e.target.value,
                    })
                  }
                  className="w-full appearance-none min-h-[36px] pl-2.5 pr-8 py-1 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg cursor-pointer"
                >
                  <option value="all">Tất cả danh mục</option>
                  {allCategoryNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="adv-date-from"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Từ ngày
                </label>
                <input
                  id="adv-date-from"
                  type="date"
                  value={advancedFilters.dateFrom}
                  onChange={(e) =>
                    onAdvancedFiltersChange({
                      ...advancedFilters,
                      dateFrom: e.target.value,
                    })
                  }
                  className="w-full min-h-[36px] px-2 py-1 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="adv-date-to"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Đến ngày
                </label>
                <input
                  id="adv-date-to"
                  type="date"
                  value={advancedFilters.dateTo}
                  onChange={(e) =>
                    onAdvancedFiltersChange({
                      ...advancedFilters,
                      dateTo: e.target.value,
                    })
                  }
                  className="w-full min-h-[36px] px-2 py-1 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="adv-min-amt"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Số tiền từ
                </label>
                <input
                  id="adv-min-amt"
                  type="number"
                  placeholder="0"
                  value={advancedFilters.minAmount}
                  onChange={(e) =>
                    onAdvancedFiltersChange({
                      ...advancedFilters,
                      minAmount: e.target.value,
                    })
                  }
                  className="w-full min-h-[36px] px-2.5 py-1 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="adv-max-amt"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Đến mức
                </label>
                <input
                  id="adv-max-amt"
                  type="number"
                  placeholder="Tối đa"
                  value={advancedFilters.maxAmount}
                  onChange={(e) =>
                    onAdvancedFiltersChange({
                      ...advancedFilters,
                      maxAmount: e.target.value,
                    })
                  }
                  className="w-full min-h-[36px] px-2.5 py-1 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-[36px] px-3 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Rows / Empty States */}
      {totalCount === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-base font-medium text-slate-900">
            Chưa có giao dịch nào
          </p>
          <p className="text-sm text-slate-500 mt-1.5 max-w-sm mx-auto">
            Ghi lại khoản thu nhập hoặc chi tiêu đầu tiên của bạn.
          </p>
          <button
            type="button"
            onClick={onFocusAddForm}
            className="mt-4 inline-flex items-center justify-center min-h-[38px] px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            Thêm giao dịch đầu tiên
          </button>
        </div>
      ) : transactions.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            Không tìm thấy giao dịch phù hợp
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Thử đổi từ khóa tìm kiếm hoặc điều chỉnh bộ lọc.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-3 inline-flex items-center justify-center min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <>
          <ul
            aria-label="Danh sách các giao dịch"
            data-testid="transaction-list"
            className="divide-y divide-slate-100"
          >
            {displayedRows.map((tx) => {
              const isBeingEdited = editingId === tx.id;
              const isIncome = tx.type === 'income';

              return (
                <li
                  key={tx.id}
                  data-testid="transaction-row"
                  className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                    isBeingEdited ? 'bg-teal-50/70' : 'hover:bg-slate-50/80'
                  }`}
                >
                  {/* Left Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {tx.title}
                      </p>
                      {tx.receiptDataUrl && (
                        <Paperclip
                          aria-label="Có hóa đơn đính kèm"
                          className="w-3.5 h-3.5 text-slate-400 shrink-0"
                        />
                      )}
                      {isBeingEdited && (
                        <span className="text-xs font-medium text-teal-800 whitespace-nowrap shrink-0">
                          Đang sửa
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                      <span>{tx.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          isIncome
                            ? 'text-emerald-700 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {isIncome ? 'Thu nhập' : 'Chi tiêu'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={tx.date} className="tabular-nums">
                        {formatDisplayDate(tx.date)}
                      </time>
                    </div>
                  </div>

                  {/* Right Amount & Actions */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span
                      className={`tabular-nums text-sm font-semibold whitespace-nowrap ${
                        isIncome ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatSignedVND(tx.amount, tx.type)}
                    </span>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onViewDetail(tx)}
                        aria-label={`Chi tiết ${tx.title}`}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Eye aria-hidden="true" className="w-3.5 h-3.5" />
                        <span className="hidden xl:inline">Chi tiết</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(tx)}
                        aria-label={`Sửa ${tx.title}`}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2 py-1 text-xs font-medium text-slate-600 hover:text-teal-800 hover:bg-teal-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
                        <span className="hidden xl:inline">Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDelete(tx)}
                        aria-label={`Xóa ${tx.title}`}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2 py-1 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                        <span className="hidden xl:inline">Xóa</span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {limitRows && transactions.length > limitRows && onViewAll && (
            <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                Đang hiển thị {displayedRows.length}/{transactions.length} giao dịch
              </span>
              <button
                type="button"
                onClick={onViewAll}
                className="font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
              >
                Xem tất cả giao dịch
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
