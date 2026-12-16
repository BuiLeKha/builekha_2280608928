import {
  type ChangeEvent,
  type FormEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ChevronDown, Paperclip, X } from 'lucide-react';
import type {
  CategoryItem,
  QuickPickPreset,
  Transaction,
  TransactionFormValues,
  TransactionType,
  ValidationErrors,
} from '../types/expense';
import {
  QUICK_PICK_PRESETS,
  formatVND,
  getTodayISO,
  parseAmountInput,
  validateTransactionInput,
} from '../utils/ledger';

interface TransactionFormProps {
  editingTransaction: Transaction | null;
  categories: CategoryItem[];
  onSubmit: (values: {
    title: string;
    amount: number;
    type: TransactionType;
    category: string;
    date: string;
    note?: string;
    receiptName?: string;
    receiptDataUrl?: string;
  }) => Promise<boolean> | boolean;
  onCancelEdit: () => void;
  titleInputRef: RefObject<HTMLInputElement | null>;
}

function getDefaultCategoryForType(
  categories: CategoryItem[],
  type: TransactionType
): string {
  const match = categories.find((c) => c.type === type);
  return match?.name ?? (type === 'income' ? 'Lương' : 'Ăn uống');
}

function getInitialValues(
  editing: Transaction | null,
  categories: CategoryItem[]
): TransactionFormValues {
  if (editing) {
    return {
      title: editing.title,
      amount: String(editing.amount),
      type: editing.type,
      category: editing.category,
      date: editing.date,
      note: editing.note ?? '',
      receiptName: editing.receiptName,
      receiptDataUrl: editing.receiptDataUrl,
    };
  }
  return {
    title: '',
    amount: '',
    type: 'expense',
    category: getDefaultCategoryForType(categories, 'expense'),
    date: getTodayISO(),
    note: '',
  };
}

export function TransactionForm({
  editingTransaction,
  categories,
  onSubmit,
  onCancelEdit,
  titleInputRef,
}: TransactionFormProps) {
  const [values, setValues] = useState<TransactionFormValues>(() =>
    getInitialValues(editingTransaction, categories)
  );
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setValues(getInitialValues(editingTransaction, categories));
    setErrors({});
    setReceiptError(null);
  }, [editingTransaction, categories]);

  const isEditing = editingTransaction !== null;
  const availableCategories = categories.filter((c) => c.type === values.type);

  const parsedPreviewAmount = parseAmountInput(values.amount);
  const showAmountPreview =
    values.amount.trim().length > 0 &&
    Number.isFinite(parsedPreviewAmount) &&
    parsedPreviewAmount > 0;

  function handleFieldChange<K extends keyof TransactionFormValues>(
    field: K,
    value: TransactionFormValues[K]
  ) {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (field in errors) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field as keyof ValidationErrors];
        return next;
      });
    }
  }

  function handleTypeChange(nextType: TransactionType) {
    setValues((prev) => ({
      ...prev,
      type: nextType,
      category: getDefaultCategoryForType(categories, nextType),
    }));
    setErrors({});
  }

  function handleQuickPick(preset: QuickPickPreset) {
    const exists = categories.some(
      (c) => c.type === preset.type && c.name === preset.category
    );
    setValues((prev) => ({
      ...prev,
      type: preset.type,
      title: preset.title,
      category: exists
        ? preset.category
        : getDefaultCategoryForType(categories, preset.type),
      amount: preset.defaultAmount ? String(preset.defaultAmount) : prev.amount,
    }));
    setErrors({});
    titleInputRef.current?.focus();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setReceiptError(null);
    if (!file) return;

    if (!/^image\/(png|jpeg|jpg|webp)$/.test(file.type)) {
      setReceiptError('Vui lòng chọn ảnh định dạng PNG, JPG hoặc WebP.');
      event.target.value = '';
      return;
    }

    if (file.size > 1_500_000) {
      setReceiptError('Ảnh hóa đơn tối đa 1,5 MB.');
      event.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setValues((prev) => ({
          ...prev,
          receiptName: file.name,
          receiptDataUrl: reader.result as string,
        }));
      }
    };
    reader.readAsDataURL(file);
  }

  function clearReceipt() {
    setValues((prev) => ({
      ...prev,
      receiptName: undefined,
      receiptDataUrl: undefined,
    }));
    setReceiptError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationErrors = validateTransactionInput(values);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const numericAmount = Math.round(parseAmountInput(values.amount));
      const ok = await onSubmit({
        title: values.title.trim(),
        amount: numericAmount,
        type: values.type,
        category: values.category,
        date: values.date,
        note: values.note.trim() || undefined,
        receiptName: values.receiptName,
        receiptDataUrl: values.receiptDataUrl,
      });

      if (ok && !isEditing) {
        setValues(getInitialValues(null, categories));
        setErrors({});
        setReceiptError(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="transaction-form-heading"
      className="bg-white border border-slate-200/90 rounded-2xl p-5"
    >
      <div className="mb-3.5">
        <h2
          id="transaction-form-heading"
          className="text-[15px] font-semibold text-slate-900"
        >
          {isEditing ? 'Chỉnh sửa giao dịch' : 'Thêm giao dịch mới'}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {isEditing
            ? 'Cập nhật thông tin và nhấn lưu thay đổi.'
            : 'Ghi nhanh khoản chi tiêu hoặc thu nhập vào nguồn tiền chung.'}
        </p>
      </div>

      {/* Type Tabs: Chi tiêu / Thu nhập */}
      <div
        role="group"
        aria-label="Chọn loại giao dịch"
        className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-3.5"
      >
        {(
          [
            { id: 'expense', label: 'Chi tiêu', activeCls: 'text-red-700' },
            { id: 'income', label: 'Thu nhập', activeCls: 'text-emerald-700' },
          ] as const
        ).map((tab) => {
          const active = values.type === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTypeChange(tab.id)}
              aria-pressed={active}
              className={`min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? `bg-white ${tab.activeCls} shadow-sm font-semibold`
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Quick Pick Presets */}
      {!isEditing && (
        <div className="mb-3.5">
          <p className="text-[11px] font-medium text-slate-500 mb-1.5">
            Chọn nhanh
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PICK_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleQuickPick(preset)}
                className="min-h-[30px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-teal-50 hover:text-teal-800 border border-slate-200 hover:border-teal-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        {/* Title */}
        <div>
          <label
            htmlFor="tx-title"
            className="block text-[12px] font-medium text-slate-700 mb-1"
          >
            Tên khoản tiền
          </label>
          <input
            ref={titleInputRef}
            id="tx-title"
            name="title"
            type="text"
            placeholder={
              values.type === 'income'
                ? 'Ví dụ: Lương tháng 12, thưởng...'
                : 'Ví dụ: Ăn sáng, cà phê, mua sắm...'
            }
            value={values.title}
            onChange={(e) => handleFieldChange('title', e.target.value)}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'tx-title-error' : undefined}
            className={`w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 bg-white border rounded-lg transition-colors ${
              errors.title
                ? 'border-red-500 focus-visible:outline-red-600'
                : 'border-slate-300 hover:border-slate-400'
            }`}
          />
          {errors.title && (
            <p id="tx-title-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
              {errors.title}
            </p>
          )}
        </div>

        {/* Amount */}
        <div>
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <label
              htmlFor="tx-amount"
              className="text-[12px] font-medium text-slate-700"
            >
              Số tiền (VNĐ)
            </label>
            {showAmountPreview && (
              <span className="text-[11px] tabular-nums text-slate-500">
                {formatVND(parsedPreviewAmount)}
              </span>
            )}
          </div>
          <div className="relative">
            <input
              id="tx-amount"
              name="amount"
              type="number"
              inputMode="numeric"
              step="1000"
              placeholder="Ví dụ: 50000"
              value={values.amount}
              onChange={(e) => handleFieldChange('amount', e.target.value)}
              aria-invalid={Boolean(errors.amount)}
              aria-describedby={errors.amount ? 'tx-amount-error' : undefined}
              className={`w-full min-h-[40px] pl-3 pr-12 py-2 text-sm tabular-nums font-medium text-slate-900 placeholder:font-normal placeholder:text-slate-400 bg-white border rounded-lg transition-colors ${
                errors.amount
                  ? 'border-red-500 focus-visible:outline-red-600'
                  : 'border-slate-300 hover:border-slate-400'
              }`}
            />
            <span
              aria-hidden="true"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none"
            >
              VNĐ
            </span>
          </div>
          {errors.amount && (
            <p id="tx-amount-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
              {errors.amount}
            </p>
          )}
        </div>

        {/* Category + Date Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="tx-category"
              className="block text-[12px] font-medium text-slate-700 mb-1"
            >
              Danh mục
            </label>
            <div className="relative">
              <select
                id="tx-category"
                name="category"
                value={values.category}
                onChange={(e) => handleFieldChange('category', e.target.value)}
                aria-invalid={Boolean(errors.category)}
                className="w-full appearance-none min-h-[40px] pl-3 pr-9 py-2 text-sm text-slate-900 bg-white border border-slate-300 hover:border-slate-400 rounded-lg cursor-pointer"
              >
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
            </div>
            {errors.category && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                {errors.category}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="tx-date"
              className="block text-[12px] font-medium text-slate-700 mb-1"
            >
              Ngày tháng
            </label>
            <input
              id="tx-date"
              name="date"
              type="date"
              value={values.date}
              onChange={(e) => handleFieldChange('date', e.target.value)}
              aria-invalid={Boolean(errors.date)}
              className={`w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 tabular-nums bg-white border rounded-lg ${
                errors.date
                  ? 'border-red-500 focus-visible:outline-red-600'
                  : 'border-slate-300 hover:border-slate-400'
              }`}
            />
            {errors.date && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                {errors.date}
              </p>
            )}
          </div>
        </div>

        {/* Note */}
        <div>
          <label
            htmlFor="tx-note"
            className="block text-[12px] font-medium text-slate-700 mb-1"
          >
            Ghi chú <span className="font-normal text-slate-400">(không bắt buộc)</span>
          </label>
          <textarea
            id="tx-note"
            rows={2}
            placeholder="Thêm chi tiết hóa đơn hoặc địa điểm..."
            value={values.note}
            onChange={(e) => handleFieldChange('note', e.target.value)}
            className="w-full px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 hover:border-slate-400 rounded-lg resize-none"
          />
        </div>

        {/* Receipt Attachment */}
        <div>
          <input
            ref={fileInputRef}
            id="tx-receipt"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="sr-only"
          />
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="tx-receipt"
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer transition-colors"
            >
              <Paperclip aria-hidden="true" className="w-3.5 h-3.5 text-slate-500" />
              <span>{values.receiptName ? 'Đổi ảnh hóa đơn' : 'Đính kèm hóa đơn'}</span>
            </label>

            {values.receiptName && (
              <div className="flex items-center gap-1.5 min-w-0 text-xs text-slate-600">
                <span className="truncate max-w-[140px]">{values.receiptName}</span>
                <button
                  type="button"
                  onClick={clearReceipt}
                  aria-label="Xóa ảnh hóa đơn"
                  className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
          {receiptError && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-700">
              {receiptError}
            </p>
          )}
        </div>

        {/* Submit Actions */}
        <div className="pt-1.5 flex flex-col gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[42px] px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 active:bg-teal-900 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {submitting
              ? 'Đang lưu...'
              : isEditing
                ? 'Lưu thay đổi'
                : 'Thêm giao dịch'}
          </button>

          {isEditing && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="w-full min-h-[38px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Hủy chỉnh sửa
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
