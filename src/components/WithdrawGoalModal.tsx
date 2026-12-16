import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowDownToLine, Landmark, Pencil, X } from 'lucide-react';
import type { BankAccount, SavingsGoal } from '../types/expense';
import {
  VIETNAM_BANKS,
  formatVND,
  normalizeAccountHolderName,
  validateBankAccountInput,
} from '../utils/ledger';

interface WithdrawGoalModalProps {
  goal: SavingsGoal | null;
  bankAccount: BankAccount | null;
  onClose: () => void;
  onConfirmWithdraw: (payload: {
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
  }) => Promise<boolean>;
}

export function WithdrawGoalModal({
  goal,
  bankAccount,
  onClose,
  onConfirmWithdraw,
}: WithdrawGoalModalProps) {
  const [amountRaw, setAmountRaw] = useState('');
  const [reason, setReason] = useState('');
  const [editingBank, setEditingBank] = useState(false);
  const [bankCode, setBankCode] = useState(VIETNAM_BANKS[0].code);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [saveForLater, setSaveForLater] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!goal) return;
    setAmountRaw('');
    setReason('');
    setError(null);
    setBusy(false);
    if (bankAccount) {
      setEditingBank(false);
      setBankCode(bankAccount.bankCode);
      setAccountNumber(bankAccount.accountNumber);
      setAccountHolder(bankAccount.accountHolder);
      setSaveForLater(false);
    } else {
      setEditingBank(true);
      setBankCode(VIETNAM_BANKS[0].code);
      setAccountNumber('');
      setAccountHolder('');
      setSaveForLater(true);
    }
  }, [goal, bankAccount]);

  useEffect(() => {
    if (!goal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goal, onClose]);

  if (!goal) return null;

  const showBankForm = editingBank || !bankAccount;
  const numericAmount = Number(amountRaw);
  const hasValidPreviewAmount =
    Number.isFinite(numericAmount) &&
    numericAmount > 0 &&
    numericAmount <= goal.currentAmount;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!goal) return;
    setError(null);

    const amt = Math.round(Number(amountRaw));
    if (!amountRaw.trim() || !Number.isFinite(amt) || amt <= 0) {
      setError('Vui lòng nhập số tiền muốn rút lớn hơn 0 đ.');
      return;
    }
    if (amt > goal.currentAmount) {
      setError(
        `Số tiền rút không được vượt quá số dư hiện có (${formatVND(goal.currentAmount)}).`
      );
      return;
    }

    let resolvedBank: {
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountHolder: string;
    };

    if (showBankForm) {
      const bank = VIETNAM_BANKS.find((b) => b.code === bankCode) ?? VIETNAM_BANKS[0];
      const check = validateBankAccountInput({
        bankName: bank.name,
        accountNumber,
        accountHolder,
      });
      if (!check.valid) {
        setError(check.error || 'Vui lòng nhập đầy đủ thông tin ngân hàng nhận tiền.');
        return;
      }
      resolvedBank = {
        bankCode: bank.code,
        bankName: bank.name,
        accountNumber: check.cleanNumber,
        accountHolder: check.cleanHolder,
      };
    } else {
      resolvedBank = {
        bankCode: bankAccount.bankCode,
        bankName: bankAccount.bankName,
        accountNumber: bankAccount.accountNumber,
        accountHolder: bankAccount.accountHolder,
      };
    }

    setBusy(true);
    try {
      const ok = await onConfirmWithdraw({
        goalId: goal.id,
        amount: amt,
        reason: reason.trim() || undefined,
        bankAccount: resolvedBank,
        saveBankAccount: showBankForm ? saveForLater : false,
      });
      if (ok) {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="withdraw-modal-title"
        data-testid="withdraw-goal-modal"
        className="w-full max-w-[480px] bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#007766]/10 text-[#007766] flex items-center justify-center shrink-0 mt-0.5">
              <ArrowDownToLine aria-hidden="true" className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="withdraw-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Rút tiền về tài khoản ngân hàng
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Mục tiêu: <span className="font-medium text-slate-700">{goal.name}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ rút tiền"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto" noValidate>
          {/* Số dư hiện có của mục tiêu */}
          <div className="rounded-xl bg-teal-50/70 border border-teal-200/80 px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-600">
              Số dư hiện có (Đã tích lũy)
            </span>
            <span className="text-base font-bold tabular-nums text-[#007766]">
              {formatVND(goal.currentAmount)}
            </span>
          </div>

          {/* Thông tin tài khoản ngân hàng nhận tiền */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Landmark aria-hidden="true" className="w-3.5 h-3.5 text-[#007766]" />
                <span>Tài khoản ngân hàng nhận tiền</span>
              </span>
              {bankAccount && !showBankForm && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBank(true);
                    setSaveForLater(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#007766] hover:text-[#00594c] cursor-pointer"
                >
                  <Pencil aria-hidden="true" className="w-3 h-3" />
                  <span>Thay đổi</span>
                </button>
              )}
              {bankAccount && showBankForm && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBank(false);
                    setBankCode(bankAccount.bankCode);
                    setAccountNumber(bankAccount.accountNumber);
                    setAccountHolder(bankAccount.accountHolder);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Dùng tài khoản đã lưu
                </button>
              )}
            </div>

            {!showBankForm && bankAccount ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 space-y-0.5">
                <p className="text-sm font-semibold text-slate-900">
                  {bankAccount.bankName}{' '}
                  <span className="font-mono font-medium text-slate-700">
                    · {bankAccount.accountNumber}
                  </span>
                </p>
                <p className="text-xs text-slate-600 uppercase tracking-wide">
                  {bankAccount.accountHolder}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="withdraw-bank-code"
                      className="block text-[11px] font-medium text-slate-700 mb-1"
                    >
                      Ngân hàng
                    </label>
                    <select
                      id="withdraw-bank-code"
                      value={bankCode}
                      onChange={(e) => setBankCode(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      {VIETNAM_BANKS.map((bank) => (
                        <option key={bank.code} value={bank.code}>
                          {bank.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="withdraw-bank-number"
                      className="block text-[11px] font-medium text-slate-700 mb-1"
                    >
                      Số tài khoản
                    </label>
                    <input
                      id="withdraw-bank-number"
                      type="text"
                      inputMode="numeric"
                      placeholder="0987654321"
                      value={accountNumber}
                      onChange={(e) =>
                        setAccountNumber(e.target.value.replace(/[^\d\s]/g, '').slice(0, 24))
                      }
                      className="w-full min-h-[38px] px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="withdraw-bank-holder"
                    className="block text-[11px] font-medium text-slate-700 mb-1"
                  >
                    Tên chủ tài khoản (viết hoa không dấu)
                  </label>
                  <input
                    id="withdraw-bank-holder"
                    type="text"
                    placeholder="NGUYEN VAN AN"
                    value={accountHolder}
                    onChange={(e) =>
                      setAccountHolder(normalizeAccountHolderName(e.target.value).slice(0, 80))
                    }
                    className="w-full min-h-[38px] px-2.5 py-1.5 text-sm uppercase font-medium bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveForLater}
                    onChange={(e) => setSaveForLater(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-[#007766]"
                  />
                  <span>Lưu cho lần sau</span>
                </label>
              </div>
            )}
          </div>

          {/* Số tiền muốn rút */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="withdraw-amount"
                className="text-xs font-semibold text-slate-800"
              >
                Số tiền muốn rút (VNĐ)
              </label>
              <button
                type="button"
                onClick={() => {
                  setAmountRaw(String(goal.currentAmount));
                  setError(null);
                }}
                className="text-xs font-semibold text-[#007766] hover:text-[#00594c] cursor-pointer"
              >
                Rút tối đa
              </button>
            </div>
            <input
              id="withdraw-amount"
              type="number"
              min="1"
              max={goal.currentAmount}
              step="10000"
              placeholder="Ví dụ: 1000000"
              value={amountRaw}
              onChange={(e) => {
                setAmountRaw(e.target.value);
                if (error) setError(null);
              }}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 bg-white border border-slate-300 focus:border-[#007766] focus:ring-2 focus:ring-[#007766]/20 rounded-lg outline-none"
            />
            {hasValidPreviewAmount && (
              <p className="text-[11px] text-slate-500 tabular-nums mt-1">
                Số dư mục tiêu còn lại sau khi rút:{' '}
                <strong className="text-slate-700">
                  {formatVND(goal.currentAmount - Math.round(numericAmount))}
                </strong>
              </p>
            )}
          </div>

          {/* Lý do rút */}
          <div>
            <label
              htmlFor="withdraw-reason"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Lý do rút <span className="text-slate-400 font-normal">(không bắt buộc)</span>
            </label>
            <input
              id="withdraw-reason"
              type="text"
              placeholder="Ví dụ: Thanh toán chi phí đột xuất..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800"
            >
              <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-1 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-[#007766] hover:bg-[#006354] disabled:opacity-60 rounded-lg cursor-pointer transition-colors"
            >
              {busy ? 'Đang xử lý...' : 'Xác nhận rút tiền'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
