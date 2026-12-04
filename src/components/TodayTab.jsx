import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Edit2,
  Lock,
  Plus,
  ShieldAlert,
  Trash2,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from 'lucide-react'
import {
  EXPENSE_CATEGORIES,
  canUserEditExpense,
  formatDateShort,
  formatINR,
  round2,
} from '../lib/budgetEngine'

export default function TodayTab({ tracker }) {
  const { selectedPlan, metrics, expenses, todayYmd } = tracker

  // Add expense form state
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0])
  const [paymentMode, setPaymentMode] = useState('UPI')
  const [expenseType, setExpenseType] = useState('regular')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  // Inline edit state
  const [editingId, setEditingId] = useState(null)
  const [editAmount, setEditAmount] = useState('')
  const [editCategory, setEditCategory] = useState(EXPENSE_CATEGORIES[0])
  const [editPaymentMode, setEditPaymentMode] = useState('UPI')
  const [editType, setEditType] = useState('regular')
  const [editNote, setEditNote] = useState('')

  const [fixedBusyId, setFixedBusyId] = useState(null)
  const [fixedErr, setFixedErr] = useState('')

  const todayExpenses = useMemo(
    () => expenses.filter((e) => e.expense_date === todayYmd),
    [expenses, todayYmd]
  )

  const dueFixedItems = useMemo(
    () => metrics.fixedStatuses.filter((f) => f.statusInfo.status === 'due'),
    [metrics.fixedStatuses]
  )

  const canLogToday = !selectedPlan.is_closed && metrics.isTodayInCycle
  const hasRegularExpenseToday = todayExpenses.some(
    (e) => e.expense_type === 'regular' && !e.is_zero_spend
  )

  async function handleAddExpense(e) {
    e.preventDefault()
    setErr('')

    const amt = round2(Number(amount) || 0)
    if (amt <= 0) {
      setErr('Enter an amount greater than 0.')
      return
    }

    setBusy(true)
    const res = await tracker.addExpense({
      expenseDate: todayYmd,
      amount: amt,
      category,
      paymentMode,
      expenseType,
      isZeroSpend: false,
      note,
    })
    setBusy(false)

    if (res?.error) {
      setErr(res.error)
      return
    }

    setAmount('')
    setNote('')
    setExpenseType('regular')
  }

  async function handleMarkZeroSpend() {
    setErr('')
    setBusy(true)
    const res = await tracker.addExpense({
      expenseDate: todayYmd,
      isZeroSpend: true,
      note: 'Zero spend day',
    })
    setBusy(false)
    if (res?.error) setErr(res.error)
  }

  function startEdit(exp) {
    setEditingId(exp.id)
    setEditAmount(String(exp.amount))
    setEditCategory(exp.category || EXPENSE_CATEGORIES[0])
    setEditPaymentMode(exp.payment_mode || 'UPI')
    setEditType(exp.expense_type || 'regular')
    setEditNote(exp.note || '')
  }

  async function handleSaveEdit(expId) {
    setErr('')
    const amt = round2(Number(editAmount) || 0)
    if (amt <= 0) {
      setErr('Amount must be greater than 0.')
      return
    }

    setBusy(true)
    const res = await tracker.updateExpense(expId, {
      amount: amt,
      category: editCategory,
      paymentMode: editPaymentMode,
      expenseType: editType,
      note: editNote,
    })
    setBusy(false)

    if (res?.error) {
      setErr(res.error)
      return
    }
    setEditingId(null)
  }

  async function handleDeleteExpense(expId) {
    setErr('')
    setBusy(true)
    const res = await tracker.deleteExpense(expId)
    setBusy(false)
    if (res?.error) setErr(res.error)
  }

  async function handlePayDueFixed(item) {
    setFixedErr('')
    setFixedBusyId(item.id)
    const res = await tracker.toggleFixedExpensePaid(item)
    setFixedBusyId(null)
    if (res?.error) setFixedErr(res.error)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Today · {formatDateShort(todayYmd)}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Variable window: {formatDateShort(metrics.variableStartDate)} –{' '}
            {formatDateShort(metrics.variableEndDate)} ({metrics.daysRemainingIncludingToday} day
            {metrics.daysRemainingIncludingToday === 1 ? '' : 's'} left)
          </p>
        </div>

        {!metrics.isLegacy && metrics.remainingToReceive > 0 && (
          <span className="text-xs font-medium px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
            Received {formatINR(metrics.totalReceived)} / {formatINR(metrics.baseBudget)} ·{' '}
            {formatINR(metrics.remainingToReceive)} pending
          </span>
        )}
      </div>

      {/* Top 3 Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Today's Cap */}
        <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              Today&apos;s Spendable Cap
            </span>
            <span>Plan: {formatINR(metrics.plannedDailyCap)}/day</span>
          </div>

          <div>
            <p className="text-3xl font-bold tracking-tight">{formatINR(metrics.todayCap)}</p>
            <p
              className={`text-xs mt-1 ${
                metrics.todayRemaining < 0 ? 'text-red-300' : 'text-emerald-300'
              }`}
            >
              {!metrics.isTodayInVariable
                ? 'Today is outside your Variable date window'
                : metrics.todayRemaining >= 0
                  ? `${formatINR(metrics.todayRemaining)} left for today`
                  : `Over today's cap by ${formatINR(Math.abs(metrics.todayRemaining))}`}
            </p>
          </div>

          <div className="pt-2 border-t border-slate-800 flex justify-between text-xs text-slate-300">
            <span>Spent today: {formatINR(metrics.spentToday)}</span>
            {metrics.emergencySpentToday > 0 && (
              <span className="text-amber-300">Emg: {formatINR(metrics.emergencySpentToday)}</span>
            )}
          </div>
        </div>

        {/* Card 2: Variable Cash & Runway */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              Variable Cash-in-Hand
            </span>
            <span>Funded: {formatINR(metrics.variableAvailableCash)}</span>
          </div>

          <div>
            <p
              className={`text-2xl font-bold ${
                metrics.variableRemainingCash < 0 ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {formatINR(metrics.variableRemainingCash)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {metrics.variableRemainingCash < 0 ? (
                <span className="text-red-600 font-medium">
                  Overspent by {formatINR(metrics.monthlyOverspend)}
                </span>
              ) : metrics.runwayDays > 0 ? (
                <>
                  Runway: <strong>~{metrics.runwayDays} days</strong>
                  {metrics.runwayUntilDate
                    ? ` (until ${formatDateShort(metrics.runwayUntilDate)})`
                    : ''}
                </>
              ) : (
                'No Variable cash left — add an installment'
              )}
            </p>
          </div>

          <div className="pt-2 border-t border-slate-100 flex justify-between text-xs text-slate-500">
            <span>Spent so far: {formatINR(metrics.totalRegularSpent)}</span>
            <span>Plan pool: {formatINR(metrics.plannedVariablePool)}</span>
          </div>
        </div>

        {/* Card 3: Fixed Quota & Emergency Vault */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <Wallet className="w-3.5 h-3.5 text-slate-700" />
              Fixed &amp; Emergency
            </span>
            {metrics.overdueFixedCount > 0 ? (
              <span className="text-red-600 font-semibold">{metrics.overdueFixedCount} Due</span>
            ) : (
              <span className="text-emerald-600 font-medium">No overdue bills</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
              <p className="text-[11px] text-slate-500">Fixed Cash Ready</p>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {formatINR(metrics.fixedRemainingCash)}
              </p>
              <p className="text-[11px] text-slate-400">
                Paid {formatINR(metrics.fixedPaidTotal)} / {formatINR(metrics.totalFixed)}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-100 p-2.5">
              <p className="text-[11px] text-amber-800">Emergency Vault</p>
              <p className="text-base font-bold text-amber-950 mt-0.5">
                {formatINR(metrics.rawEmergencyBalance)}
              </p>
              <p className="text-[11px] text-amber-700">
                Target {formatINR(metrics.initialEmergencyReserve)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Due / Overdue Fixed Expenses Alert */}
      {dueFixedItems.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-red-800 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Fixed Expenses Due ({dueFixedItems.length})</span>
          </div>

          {fixedErr && (
            <div className="rounded-lg bg-white border border-red-200 px-3 py-2 text-xs text-red-700">
              {fixedErr}
            </div>
          )}

          <div className="space-y-2">
            {dueFixedItems.map((item) => {
              const info = item.statusInfo
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-xl border border-red-200 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium text-slate-900">{item.title}</span>
                      <span className="font-semibold text-slate-900">{formatINR(item.amount)}</span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                        {info.label}
                      </span>
                    </div>
                    {!info.canToggle && (
                      <p className="text-[11px] text-red-600 mt-0.5">
                        Fixed cash available: {formatINR(metrics.fixedRemainingCash)} — add an
                        installment or transfer from Variable in Settings.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={fixedBusyId === item.id || !info.canToggle || selectedPlan.is_closed}
                    onClick={() => handlePayDueFixed(item)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-medium hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{fixedBusyId === item.id ? 'Updating...' : 'Mark Paid'}</span>
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Quick Add Expense Form */}
      {canLogToday ? (
        <form
          onSubmit={handleAddExpense}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-900 text-sm">Log Expense for Today</h3>

            {!hasRegularExpenseToday && !metrics.hasZeroSpendToday && (
              <button
                type="button"
                disabled={busy}
                onClick={handleMarkZeroSpend}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Mark Zero Spend Today</span>
              </button>
            )}
          </div>

          {err && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {err}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Amount (₹)"
              className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white"
            >
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
            </select>

            <select
              value={expenseType}
              onChange={(e) => setExpenseType(e.target.value)}
              className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white"
            >
              <option value="regular">Variable Pool (Regular)</option>
              <option value="emergency">Emergency Vault</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Short note (optional, e.g. Dinner, Auto fare)"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 text-white px-5 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{busy ? 'Saving...' : 'Add Expense'}</span>
            </button>
          </div>

          {expenseType === 'emergency' && (
            <p className="text-xs text-amber-700 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              This will be deducted from your Emergency Vault (current balance:{' '}
              {formatINR(metrics.rawEmergencyBalance)}).
            </p>
          )}
        </form>
      ) : (
        <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600">
          {selectedPlan.is_closed
            ? 'This month is closed. Switch to your active month from the top bar to log expenses.'
            : 'Today is not inside the selected month. Switch to the current month to log today’s expenses.'}
        </div>
      )}

      {/* Today's Logged Entries */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="font-semibold text-slate-900 text-sm">
          Today&apos;s Entries ({todayExpenses.length})
        </h3>

        {todayExpenses.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No expenses logged for today yet.</p>
        ) : (
          <div className="space-y-2">
            {todayExpenses.map((exp) => {
              const editable = !selectedPlan.is_closed && canUserEditExpense(exp.expense_date, todayYmd)

              if (editingId === exp.id) {
                return (
                  <div
                    key={exp.id}
                    className="rounded-xl border border-slate-300 bg-slate-50 p-3 space-y-2"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        {EXPENSE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <select
                        value={editPaymentMode}
                        onChange={(e) => setEditPaymentMode(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="UPI">UPI</option>
                        <option value="Cash">Cash</option>
                      </select>
                      <select
                        value={editType}
                        onChange={(e) => setEditType(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="regular">Regular</option>
                        <option value="emergency">Emergency</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        placeholder="Note"
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveEdit(exp.id)}
                        className="p-2 rounded-lg bg-slate-900 text-white cursor-pointer"
                        title="Save"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-2 rounded-lg border border-slate-300 bg-white text-slate-600 cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )
              }

              return (
                <div
                  key={exp.id}
                  className="rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {exp.is_zero_spend ? (
                        <span className="font-medium text-emerald-700">Zero Spend Day</span>
                      ) : (
                        <>
                          <span className="font-semibold text-slate-900">
                            {formatINR(exp.amount)}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                            {exp.category}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {exp.payment_mode}
                          </span>
                          {exp.expense_type === 'emergency' && (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">
                              Emergency
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    {exp.note && <p className="text-xs text-slate-500 mt-0.5 truncate">{exp.note}</p>}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {editable ? (
                      <>
                        {!exp.is_zero_spend && (
                          <button
                            type="button"
                            onClick={() => startEdit(exp)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp.id)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <span className="text-slate-400 p-1.5" title="Locked">
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}