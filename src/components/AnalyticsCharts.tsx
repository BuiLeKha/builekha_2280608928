import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CategoryBreakdownItem, DailyTrendPoint } from '../types/expense';
import { formatCompactVND, formatDisplayDate, formatVND } from '../utils/ledger';

interface AnalyticsChartsProps {
  categoryBreakdown: CategoryBreakdownItem[];
  dailyTrend: DailyTrendPoint[];
  totalExpense: number;
}

export function AnalyticsCharts({
  categoryBreakdown,
  dailyTrend,
  totalExpense,
}: AnalyticsChartsProps) {
  return (
    <section
      aria-label="Biểu đồ phân tích thu chi"
      className="grid grid-cols-1 xl:grid-cols-12 gap-4"
    >
      {/* Donut Chart: Chi tiêu theo danh mục */}
      <div className="xl:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col">
        <div className="mb-3">
          <h2 className="text-[15px] font-semibold text-slate-900">
            Biểu đồ chi tiêu theo danh mục
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Phân bổ các khoản chi tiêu trong kỳ
          </p>
        </div>

        {categoryBreakdown.length === 0 ? (
          <div className="flex-1 min-h-[220px] flex items-center justify-center text-sm text-slate-500">
            Chưa có khoản chi tiêu để hiển thị biểu đồ.
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-4 flex-1">
            <div className="relative w-44 h-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryBreakdown}
                    dataKey="amount"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={76}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {categoryBreakdown.map((item) => (
                      <Cell key={item.name} fill={item.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatVND(Number(value)),
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                <span className="text-[11px] text-slate-500">Tổng chi</span>
                <span className="text-xs font-bold tabular-nums text-slate-900 mt-0.5">
                  {formatCompactVND(totalExpense)}
                </span>
              </div>
            </div>

            <ul className="w-full space-y-2 min-w-0">
              {categoryBreakdown.map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-slate-700 font-medium truncate">
                      {item.name}
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {item.percentage}%
                    </span>
                  </div>
                  <span className="tabular-nums font-semibold text-slate-900 whitespace-nowrap shrink-0">
                    {formatCompactVND(item.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Line Chart: Xu hướng thu chi trong tháng */}
      <div className="xl:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">
              Xu hướng thu chi trong tháng
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              So sánh thu nhập và chi tiêu theo từng ngày phát sinh
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-[3px] bg-emerald-700"
              />
              Thu nhập
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-[3px] bg-red-600"
              />
              Chi tiêu
            </span>
          </div>
        </div>

        {dailyTrend.length === 0 ? (
          <div className="flex-1 min-h-[220px] flex items-center justify-center text-sm text-slate-500">
            Chưa có dữ liệu thu chi để vẽ xu hướng.
          </div>
        ) : (
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={dailyTrend}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(val: number) => formatCompactVND(val)}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as DailyTrendPoint | undefined;
                    return row ? `Ngày ${formatDisplayDate(row.date)}` : '';
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatVND(Number(value)),
                    name === 'income' ? 'Thu nhập' : 'Chi tiêu',
                  ]}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="linear"
                  dataKey="income"
                  name="income"
                  stroke="#15803d"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#15803d', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="linear"
                  dataKey="expense"
                  name="expense"
                  stroke="#dc2626"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#dc2626', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
