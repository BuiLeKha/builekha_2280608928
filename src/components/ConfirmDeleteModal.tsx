import { useEffect, useRef } from 'react';
import type { Transaction } from '../types/expense';
import { formatDisplayDate, formatSignedVND } from '../utils/ledger';

interface ConfirmDeleteModalProps {
  transaction: Transaction | null;
  onCancel: () => void;
  onConfirm: (id: string) => void;
}

export function ConfirmDeleteModal({
  transaction,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!transaction) return;

    cancelButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCancel();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [transaction, onCancel]);

  if (!transaction) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      aria-describedby="delete-modal-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
        <h3
          id="delete-modal-title"
          className="text-lg font-semibold text-slate-900"
        >
          Xóa giao dịch này?
        </h3>
        <p id="delete-modal-desc" className="mt-2 text-sm text-slate-600">
          Bạn có chắc muốn xóa khoản tiền sau khỏi lịch sử? Hành động này không
          thể hoàn tác.
        </p>

        <div className="mt-4 py-3 border-y border-slate-100 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {transaction.title}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {transaction.category} · {formatDisplayDate(transaction.date)}
            </p>
          </div>
          <span
            className={`tabular-nums text-sm font-semibold whitespace-nowrap shrink-0 ${
              transaction.type === 'income'
                ? 'text-emerald-700'
                : 'text-red-700'
            }`}
          >
            {formatSignedVND(transaction.amount, transaction.type)}
          </span>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() => onConfirm(transaction.id)}
            className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Xác nhận xóa
          </button>
        </div>
      </div>
    </div>
  );
}
