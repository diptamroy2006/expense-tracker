import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  Check,
  Edit2,
  Lock,
  Plus,
  PlusCircle,
  Sliders,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react'
import {
  addDays,
  computeAutoInstallmentSplit,
  daysBetweenInclusive,
  formatCycleLabel,
  formatDateShort,
  formatINR,
  getMonthBounds,
  round2,
} from '../lib/budgetEngine'

function clampDate(dateStr, minDate, maxDate) {
  if (!dateStr) return minDate
  if (dateStr < minDate) return minDate
  if (dateStr > maxDate) return maxDate
  return dateStr
}

function CreatePlanForm({ tracker, initialYm, onCancel }) {
  const [targetYm, setTargetYm] = useState(initialYm)
  const [baseBudget, setBaseBudget] = useState('')
  const [emergencyReserve, setEmergencyReserve] = useState('0')

  const bounds = useMemo(() => {
    const [y, m] = targetYm.split('-').map(Number)
    return getMonthBounds(y, m)
  }, [targetYm])

  const [varStart, setVarStart] = useState(bounds.startDate)
  const [varEnd, setVarEnd] = useState(bounds.endDate)
  const [fixedRows, setFixedRows] = useState([
    { title: '', amount: '', dueDate: bounds.startDate },
  ])

  const [initialReceived, setInitialReceived] = useState('')
  const [splitMode, setSplitMode] = useState('auto')
  const [manualEmg, setManualEmg] = useState('0')
  const [manualFixed, setManualFixed] = useState('0')
  const [manualVar, setManualVar] = useState('0')

  const [carryPreview, setCarryPreview] = useState({
    poolRollover: 0,
    emergencyCarry: 0,
    advanceBudget: 0,
    hasPrevious: false,
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    setVarStart(bounds.startDate)
    setVarEnd(bounds.endDate)
    setFixedRows((prev) =>
      prev.map((row) => ({
        ...row,
        dueDate: clampDate(row.dueDate, bounds.startDate, bounds.endDate),
      }))
    )

    let active = true
    tracker.computePrevCarryoverForDate(tracker.plans, bounds.startDate).then((info) => {
      if (active) setCarryPreview(info)
    })
    return () => {
      active = false
    }
  }, [bounds.startDate, bounds.endDate, tracker])

  const alreadyExists = useMemo(
    () => tracker.plans.some((p) => p.cycle_start_date === bounds.startDate),
    [tracker.plans, bounds.startDate]
  )

  const plannedTotalNum = round2(Number(baseBudget) || 0)
  const emgTargetNum = round2(Number(emergencyReserve) || 0)
  const validFixedList = useMemo(
    () =>
      fixedRows
        .filter((r) => r.title.trim() && Number(r.amount) > 0)
        .map((r, i) => ({
          id: `temp-${i}`,
          title: r.title.trim(),
          amount: round2(Number(r.amount)),
          dueDate: clampDate(r.dueDate, bounds.startDate, bounds.endDate),
          due_date: clampDate(r.dueDate, bounds.startDate, bounds.endDate),
        })),
    [fixedRows, bounds.startDate, bounds.endDate]
  )

  const fixedSum = round2(validFixedList.reduce((s, f) => s + f.amount, 0))
  const negCarry = Math.min(0, round2(carryPreview.poolRollover))
  const plannedVariable = round2(plannedTotalNum - emgTargetNum - fixedSum + negCarry)
  const varDays = Math.max(1, daysBetweenInclusive(varStart, varEnd))
  const estDailyCap = plannedVariable > 0 ? round2(plannedVariable / varDays) : 0

  const autoPreview = useMemo(() => {
    const amt = round2(Number(initialReceived) || 0)
    if (amt <= 0 || plannedTotalNum <= 0) return null

    const mockPlan = {
      cycle_start_date: bounds.startDate,
      cycle_end_date: bounds.endDate,
      variable_start_date: varStart,
      variable_end_date: varEnd,
      base_budget: plannedTotalNum,
      initial_emergency_reserve: emgTargetNum,
    }

    const simulatedInst = []
    if (carryPreview.advanceBudget > 0) {
      const adv = computeAutoInstallmentSplit({
        amount: carryPreview.advanceBudget,
        plan: mockPlan,
        fixedExpenses: validFixedList,
        existingInstallments: [],
      })
      simulatedInst.push({
        amount: carryPreview.advanceBudget,
        emergency_alloc: adv.emergencyAlloc,
        fixed_alloc: adv.fixedAlloc,
        variable_alloc: adv.variableAlloc,
        excess_advance: adv.excessAdvance,
      })
    }

    return computeAutoInstallmentSplit({
      amount: amt,
      plan: mockPlan,
      fixedExpenses: validFixedList,
      existingInstallments: simulatedInst,
    })
  }, [
    initialReceived,
    plannedTotalNum,
    emgTargetNum,
    bounds.startDate,
    bounds.endDate,
    varStart,
    varEnd,
    validFixedList,
    carryPreview.advanceBudget,
  ])

  function applyVarPreset(days) {
    if (days === 'full') {
      setVarStart(bounds.startDate)
      setVarEnd(bounds.endDate)
      return
    }
    const endCandidate = addDays(varStart, days - 1)
    setVarEnd(endCandidate > bounds.endDate ? bounds.endDate : endCandidate)
  }

  function switchToManual() {
    setSplitMode('manual')
    if (autoPreview) {
      setManualEmg(String(autoPreview.emergencyAlloc))
      setManualFixed(String(autoPreview.fixedAlloc))
      setManualVar(String(autoPreview.variableAlloc))
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setErr('')

    if (alreadyExists) {
      setErr('A plan already exists for this month. Pick another month.')
      return
    }
    if (plannedTotalNum <= 0) {
      setErr('Enter a planned monthly budget greater than 0.')
      return
    }
    if (emgTargetNum < 0 || emgTargetNum > plannedTotalNum) {
      setErr('Emergency Vault target must be between 0 and your planned budget.')
      return
    }
    if (emgTargetNum + fixedSum > plannedTotalNum) {
      setErr('Emergency Vault + Fixed Expenses cannot exceed your Planned Budget.')
      return
    }

    const initAmt = round2(Number(initialReceived) || 0)
    let manualSplitPayload = null

    if (initAmt > 0 && splitMode === 'manual' && autoPreview) {
      const mE = round2(Number(manualEmg) || 0)
      const mF = round2(Number(manualFixed) || 0)
      const mV = round2(Number(manualVar) || 0)
      if (Math.abs(round2(mE + mF + mV) - autoPreview.usableAmount) > 0.05) {
        setErr(
          `Manual split must add up to ${formatINR(autoPreview.usableAmount)} (usable amount for this cycle).`
        )
        return
      }
      manualSplitPayload = {
        emergencyAlloc: mE,
        fixedAlloc: mF,
        variableAlloc: mV,
      }
    }

    const [year, month] = targetYm.split('-').map(Number)
    setBusy(true)
    const res = await tracker.createMonthlyPlan({
      year,
      month,
      baseBudget: plannedTotalNum,
      initialEmergencyReserve: emgTargetNum,
      variableStartDate: varStart,
      variableEndDate: varEnd,
      initialFixedList: validFixedList,
      initialReceivedAmount: initAmt,
      initialSplitMode: splitMode,
      initialManualSplit: manualSplitPayload,
    })
    setBusy(false)

    if (res?.error) {
      setErr(res.error)
      return
    }

    if (onCancel) onCancel()
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Create Monthly Budget Plan</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Set your target month, Emergency Vault, due-dated Fixed bills, and Variable days.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {err && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
          {err}
        </div>
      )}

      {/* Target Month & Core Numbers */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Planning For Month
          </label>
          <input
            type="month"
            required
            value={targetYm}
            onChange={(e) => setTargetYm(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          {alreadyExists && (
            <p className="text-[11px] text-red-600 mt-1">Plan already exists for this month.</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Planned Monthly Budget (₹)
          </label>
          <input
            type="number"
            min="1"
            step="0.01"
            required
            value={baseBudget}
            onChange={(e) => setBaseBudget(e.target.value)}
            placeholder="e.g. 7000"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Emergency Vault Reserve (₹)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={emergencyReserve}
            onChange={(e) => setEmergencyReserve(e.target.value)}
            placeholder="e.g. 2000"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>
      </div>

      {/* Carryover Info Banner */}
      {carryPreview.hasPrevious &&
        (carryPreview.emergencyCarry > 0 ||
          carryPreview.advanceBudget > 0 ||
          carryPreview.poolRollover < 0) && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
            <p className="font-semibold text-slate-800">Carryover from previous cycle:</p>
            {carryPreview.emergencyCarry > 0 && (
              <p className="text-emerald-700">
                • Emergency Vault Carry: {formatINR(carryPreview.emergencyCarry)}
              </p>
            )}
            {carryPreview.advanceBudget > 0 && (
              <p className="text-blue-700">
                • Advance Budget Received: {formatINR(carryPreview.advanceBudget)} (auto-applied as
                already received)
              </p>
            )}
            {carryPreview.poolRollover < 0 && (
              <p className="text-red-700">
                • Uncovered Overspend Deduction: {formatINR(carryPreview.poolRollover)} (deducted
                from Variable only)
              </p>
            )}
          </div>
        )}

      {/* Fixed Expenses with Due Dates */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Fixed Expenses (Full Month)</h3>
            <p className="text-xs text-slate-500">
              Rent, tuition fees, recharges — each with its exact due date.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setFixedRows((prev) => [
                ...prev,
                { title: '', amount: '', dueDate: bounds.startDate },
              ])
            }
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Row
          </button>
        </div>

        <div className="space-y-2">
          {fixedRows.map((row, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input
                type="text"
                value={row.title}
                onChange={(e) =>
                  setFixedRows((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r))
                  )
                }
                placeholder="Expense name (e.g. Room Rent)"
                className="sm:col-span-5 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={row.amount}
                onChange={(e) =>
                  setFixedRows((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r))
                  )
                }
                placeholder="Amount (₹)"
                className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              <input
                type="date"
                min={bounds.startDate}
                max={bounds.endDate}
                value={row.dueDate}
                onChange={(e) =>
                  setFixedRows((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, dueDate: e.target.value } : r))
                  )
                }
                className="sm:col-span-3 rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
              />
              <button
                type="button"
                onClick={() =>
                  setFixedRows((prev) =>
                    prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                  )
                }
                className="sm:col-span-1 p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex justify-center cursor-pointer"
                title="Remove row"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Variable Expense Duration */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Variable Expenses Window</h3>
            <p className="text-xs text-slate-500">
              Defaults to the full month ({bounds.totalDays} days). Shorten it if you only stay for
              20 or 15 days.
            </p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => applyVarPreset('full')}
              className="text-xs px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Full ({bounds.totalDays}d)
            </button>
            <button
              type="button"
              onClick={() => applyVarPreset(20)}
              className="text-xs px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              20 Days
            </button>
            <button
              type="button"
              onClick={() => applyVarPreset(15)}
              className="text-xs px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              15 Days
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Variable Start Date
            </label>
            <input
              type="date"
              min={bounds.startDate}
              max={bounds.endDate}
              value={varStart}
              onChange={(e) => {
                const next = e.target.value
                setVarStart(next)
                if (next > varEnd) setVarEnd(next)
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Variable End Date
            </label>
            <input
              type="date"
              min={varStart}
              max={bounds.endDate}
              value={varEnd}
              onChange={(e) => setVarEnd(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        {/* Live Planned Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Emergency Vault</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">{formatINR(emgTargetNum)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Fixed Quota</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">{formatINR(fixedSum)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Variable Pool ({varDays}d)</p>
            <p
              className={`text-sm font-semibold mt-0.5 ${
                plannedVariable < 0 ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {formatINR(plannedVariable)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Est. Daily Cap</p>
            <p className="text-sm font-semibold text-emerald-700 mt-0.5">
              {formatINR(estDailyCap)}/day
            </p>
          </div>
        </div>
      </div>

      {/* Optional First Installment */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Money Received Right Now (Optional)
          </h3>
          <p className="text-xs text-slate-500">
            Leave empty or 0 if you haven&apos;t received money yet. You can add installments anytime
            before the month ends.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-end">
          <div className="w-full sm:w-56">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Initial Received Amount (₹)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={initialReceived}
              onChange={(e) => setInitialReceived(e.target.value)}
              placeholder="e.g. 4000"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {autoPreview && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSplitMode('auto')}
                className={`px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                  splitMode === 'auto'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Auto Split
              </button>
              <button
                type="button"
                onClick={switchToManual}
                className={`px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                  splitMode === 'manual'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Manual Split
              </button>
            </div>
          )}
        </div>

        {autoPreview && splitMode === 'auto' && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
            <p className="font-medium text-slate-800">Auto-split preview:</p>
            <p className="text-slate-600">
              Emergency: <strong>{formatINR(autoPreview.emergencyAlloc)}</strong> · Fixed:{' '}
              <strong>{formatINR(autoPreview.fixedAlloc)}</strong> · Variable:{' '}
              <strong>{formatINR(autoPreview.variableAlloc)}</strong>
            </p>
            {autoPreview.excessAdvance > 0 && (
              <p className="text-blue-700">
                Excess {formatINR(autoPreview.excessAdvance)} will carry to next month as Advance
                Budget.
              </p>
            )}
          </div>
        )}

        {autoPreview && splitMode === 'manual' && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
            <p className="text-xs text-slate-600">
              Split <strong>{formatINR(autoPreview.usableAmount)}</strong> across buckets:
            </p>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Emergency (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={manualEmg}
                  onChange={(e) => setManualEmg(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Fixed (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={manualFixed}
                  onChange={(e) => setManualFixed(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Variable (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={manualVar}
                  onChange={(e) => setManualVar(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={busy || alreadyExists}
        className="w-full sm:w-auto rounded-xl bg-slate-900 text-white px-5 py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
      >
        {busy ? 'Creating Plan...' : 'Save Monthly Plan'}
      </button>
    </form>
  )
}

export default function MonthlyPlanTab({ tracker }) {
  const { selectedPlan, metrics, installments, topups, transfers, todayYmd } = tracker
  const [creatingNew, setCreatingNew] = useState(false)

  // Installment modal/form state
  const [instAmount, setInstAmount] = useState('')
  const [instNote, setInstNote] = useState('')
  const [instSplitMode, setInstSplitMode] = useState('auto')
  const [instManualEmg, setInstManualEmg] = useState('0')
  const [instManualFixed, setInstManualFixed] = useState('0')
  const [instManualVar, setInstManualVar] = useState('0')
  const [instBusy, setInstBusy] = useState(false)
  const [instMsg, setInstMsg] = useState('')
  const [instErr, setInstErr] = useState('')

  // Extra top-up form state
  const [topupAmount, setTopupAmount] = useState('')
  const [topupNote, setTopupNote] = useState('')
  const [topupBusy, setTopupBusy] = useState(false)
  const [topupErr, setTopupErr] = useState('')

  // Variable range edit state
  const [editingVarRange, setEditingVarRange] = useState(false)
  const [editVarStart, setEditVarStart] = useState('')
  const [editVarEnd, setEditVarEnd] = useState('')
  const [varRangeBusy, setVarRangeBusy] = useState(false)
  const [varRangeErr, setVarRangeErr] = useState('')

  // Fixed expense add/edit state
  const [newFixedTitle, setNewFixedTitle] = useState('')
  const [newFixedAmount, setNewFixedAmount] = useState('')
  const [newFixedDue, setNewFixedDue] = useState('')
  const [fixedBusy, setFixedBusy] = useState(false)
  const [fixedErr, setFixedErr] = useState('')
  const [editingFixedId, setEditingFixedId] = useState(null)
  const [editFixedTitle, setEditFixedTitle] = useState('')
  const [editFixedAmount, setEditFixedAmount] = useState('')
  const [editFixedDue, setEditFixedDue] = useState('')

  useEffect(() => {
    if (selectedPlan) {
      setEditVarStart(selectedPlan.variable_start_date || selectedPlan.cycle_start_date)
      setEditVarEnd(selectedPlan.variable_end_date || selectedPlan.cycle_end_date)
      setNewFixedDue(selectedPlan.cycle_start_date)
    }
  }, [selectedPlan])

  const defaultCreateYm = useMemo(() => {
    if (!selectedPlan) return tracker.selectedCycleStart.slice(0, 7)
    const [y, m] = selectedPlan.cycle_start_date.split('-').map(Number)
    const nextY = m === 12 ? y + 1 : y
    const nextM = m === 12 ? 1 : m + 1
    return `${nextY}-${String(nextM).padStart(2, '0')}`
  }, [selectedPlan, tracker.selectedCycleStart])

  const instAutoPreview = useMemo(() => {
    const amt = round2(Number(instAmount) || 0)
    if (!selectedPlan || amt <= 0) return null
    return computeAutoInstallmentSplit({
      amount: amt,
      plan: selectedPlan,
      fixedExpenses: tracker.fixedExpenses,
      existingInstallments: installments,
    })
  }, [instAmount, selectedPlan, tracker.fixedExpenses, installments])

  if (!selectedPlan || creatingNew) {
    return (
      <CreatePlanForm
        tracker={tracker}
        initialYm={defaultCreateYm}
        onCancel={selectedPlan ? () => setCreatingNew(false) : null}
      />
    )
  }

  const canAddInstallment = !selectedPlan.is_closed && todayYmd <= selectedPlan.cycle_end_date
  const fundingPct =
    metrics.baseBudget > 0
      ? Math.min(100, Math.round((metrics.receivedTowardPlan / metrics.baseBudget) * 100))
      : 0

  function switchInstToManual() {
    setInstSplitMode('manual')
    if (instAutoPreview) {
      setInstManualEmg(String(instAutoPreview.emergencyAlloc))
      setInstManualFixed(String(instAutoPreview.fixedAlloc))
      setInstManualVar(String(instAutoPreview.variableAlloc))
    }
  }

  async function handleAddInstallment(e) {
    e.preventDefault()
    setInstErr('')
    setInstMsg('')

    const amt = round2(Number(instAmount) || 0)
    if (amt <= 0) {
      setInstErr('Enter an amount greater than 0.')
      return
    }

    setInstBusy(true)
    const res = await tracker.addInstallment({
      amount: amt,
      splitMode: instSplitMode,
      manualSplit:
        instSplitMode === 'manual'
          ? {
              emergencyAlloc: Number(instManualEmg) || 0,
              fixedAlloc: Number(instManualFixed) || 0,
              variableAlloc: Number(instManualVar) || 0,
            }
          : null,
      note: instNote,
    })
    setInstBusy(false)

    if (res?.error) {
      setInstErr(res.error)
      return
    }

    setInstAmount('')
    setInstNote('')
    setInstSplitMode('auto')
    setInstMsg('Installment added and allocated.')
  }

  async function handleAddTopup(e) {
    e.preventDefault()
    setTopupErr('')
    const amt = round2(Number(topupAmount) || 0)
    if (amt <= 0) {
      setTopupErr('Enter a top-up amount greater than 0.')
      return
    }

    setTopupBusy(true)
    const res = await tracker.addTopup({ totalAmount: amt, note: topupNote })
    setTopupBusy(false)
    if (res?.error) {
      setTopupErr(res.error)
      return
    }
    setTopupAmount('')
    setTopupNote('')
  }

  async function handleSaveVarRange(e) {
    e.preventDefault()
    setVarRangeErr('')
    setVarRangeBusy(true)
    const res = await tracker.updateVariableDateRange({
      variableStartDate: editVarStart,
      variableEndDate: editVarEnd,
    })
    setVarRangeBusy(false)
    if (res?.error) {
      setVarRangeErr(res.error)
      return
    }
    setEditingVarRange(false)
  }

  function applyEditVarPreset(days) {
    if (days === 'full') {
      setEditVarStart(selectedPlan.cycle_start_date)
      setEditVarEnd(selectedPlan.cycle_end_date)
      return
    }
    const candidate = addDays(editVarStart, days - 1)
    setEditVarEnd(candidate > selectedPlan.cycle_end_date ? selectedPlan.cycle_end_date : candidate)
  }

  async function handleAddFixed(e) {
    e.preventDefault()
    setFixedErr('')
    if (!newFixedTitle.trim() || Number(newFixedAmount) <= 0) {
      setFixedErr('Enter title and amount for the fixed expense.')
      return
    }
    setFixedBusy(true)
    const res = await tracker.addFixedExpense({
      title: newFixedTitle,
      amount: Number(newFixedAmount),
      dueDate: newFixedDue || selectedPlan.cycle_start_date,
    })
    setFixedBusy(false)
    if (res?.error) {
      setFixedErr(res.error)
      return
    }
    setNewFixedTitle('')
    setNewFixedAmount('')
  }

  async function handleTogglePaid(item) {
    setFixedErr('')
    setFixedBusy(true)
    const res = await tracker.toggleFixedExpensePaid(item)
    setFixedBusy(false)
    if (res?.error) setFixedErr(res.error)
  }

  async function handleSaveFixedEdit(id) {
    setFixedErr('')
    setFixedBusy(true)
    const res = await tracker.updateFixedExpense(id, {
      title: editFixedTitle,
      amount: Number(editFixedAmount),
      dueDate: editFixedDue,
    })
    setFixedBusy(false)
    if (res?.error) {
      setFixedErr(res.error)
      return
    }
    setEditingFixedId(null)
  }

  async function handleDeleteFixed(id) {
    setFixedErr('')
    setFixedBusy(true)
    const res = await tracker.deleteFixedExpense(id)
    setFixedBusy(false)
    if (res?.error) setFixedErr(res.error)
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Monthly Plan · {formatCycleLabel(selectedPlan.cycle_start_date, selectedPlan.cycle_end_date)}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {selectedPlan.is_closed
              ? 'This cycle is closed and settled.'
              : `Active cycle (${metrics.totalCycleDays} days)`}
          </p>
        </div>

        <button
          onClick={() => setCreatingNew(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 text-white px-3.5 py-2 text-xs sm:text-sm font-medium hover:bg-slate-800 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>New Month Plan</span>
        </button>
      </div>

      {/* Part-by-Part Funding Overview */}
      {!metrics.isLegacy && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-slate-700" />
              <h3 className="font-semibold text-slate-900 text-sm">Budget Funding Status</h3>
            </div>
            <span className="text-xs font-medium text-slate-600">{fundingPct}% funded</span>
          </div>

          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-slate-900 rounded-full transition-all"
              style={{ width: `${fundingPct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <p className="text-xs text-slate-500">Planned Budget</p>
              <p className="font-semibold text-slate-900 mt-0.5">{formatINR(metrics.baseBudget)}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
              <p className="text-xs text-emerald-700">Received So Far</p>
              <p className="font-semibold text-emerald-900 mt-0.5">
                {formatINR(metrics.totalReceived)}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
              <p className="text-xs text-amber-700">Remaining to Receive</p>
              <p className="font-semibold text-amber-900 mt-0.5">
                {formatINR(metrics.remainingToReceive)}
              </p>
            </div>
            <div className="rounded-xl bg-blue-50 border border-blue-100 p-3">
              <p className="text-xs text-blue-700">Next Month Advance</p>
              <p className="font-semibold text-blue-900 mt-0.5">
                {formatINR(metrics.excessAdvance)}
              </p>
            </div>
          </div>

          {/* Add Installment Form */}
          {canAddInstallment ? (
            <form
              onSubmit={handleAddInstallment}
              className="pt-3 border-t border-slate-100 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800">
                  Add Budget Installment (counts toward planned {formatINR(metrics.baseBudget)})
                </p>
                {instAutoPreview && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInstSplitMode('auto')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        instSplitMode === 'auto'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Auto Split
                    </button>
                    <button
                      type="button"
                      onClick={switchInstToManual}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        instSplitMode === 'manual'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Manual Split
                    </button>
                  </div>
                )}
              </div>

              {instErr && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  {instErr}
                </div>
              )}
              {instMsg && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700">
                  {instMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={instAmount}
                  onChange={(e) => setInstAmount(e.target.value)}
                  placeholder="Received amount (₹)"
                  className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={instNote}
                  onChange={(e) => setInstNote(e.target.value)}
                  placeholder="Note (optional, e.g. 2nd installment)"
                  className="sm:col-span-5 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={instBusy}
                  className="sm:col-span-3 rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {instBusy ? 'Adding...' : 'Add Installment'}
                </button>
              </div>

              {instAutoPreview && instSplitMode === 'auto' && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                  <p className="text-slate-700">
                    <strong>Auto-split:</strong> Emergency{' '}
                    <strong>{formatINR(instAutoPreview.emergencyAlloc)}</strong> · Fixed{' '}
                    <strong>{formatINR(instAutoPreview.fixedAlloc)}</strong> · Variable{' '}
                    <strong>{formatINR(instAutoPreview.variableAlloc)}</strong>
                  </p>
                  {instAutoPreview.excessAdvance > 0 && (
                    <p className="text-blue-700">
                      Excess <strong>{formatINR(instAutoPreview.excessAdvance)}</strong> exceeds
                      planned budget and will be saved as Advance Budget for next month.
                    </p>
                  )}
                </div>
              )}

              {instAutoPreview && instSplitMode === 'manual' && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                  <p className="text-xs text-slate-700">
                    Manually split <strong>{formatINR(instAutoPreview.usableAmount)}</strong>:
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Emergency (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={instManualEmg}
                        onChange={(e) => setInstManualEmg(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Fixed (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={instManualFixed}
                        onChange={(e) => setInstManualFixed(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Variable (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={instManualVar}
                        onChange={(e) => setInstManualVar(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}
            </form>
          ) : (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Installments cannot be added after the month has ended (
              {formatDateShort(selectedPlan.cycle_end_date)}).
            </p>
          )}
        </div>
      )}

      {/* SECTION 1: VARIABLE EXPENSES */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <h3 className="font-semibold text-slate-900">1. Variable Payments</h3>
          </div>
          {!selectedPlan.is_closed && (
            <button
              type="button"
              onClick={() => setEditingVarRange((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{editingVarRange ? 'Close Days' : `${metrics.totalVariableDays} Days Window`}</span>
            </button>
          )}
        </div>

        <p className="text-xs text-slate-500">
          Active Variable Window: <strong>{formatDateShort(metrics.variableStartDate)}</strong> to{' '}
          <strong>{formatDateShort(metrics.variableEndDate)}</strong> ({metrics.totalVariableDays}{' '}
          days) · Plan daily rate: <strong>{formatINR(metrics.plannedDailyCap)}/day</strong>
        </p>

        {editingVarRange && (
          <form
            onSubmit={handleSaveVarRange}
            className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-3"
          >
            {varRangeErr && <p className="text-xs text-red-600">{varRangeErr}</p>}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyEditVarPreset('full')}
                className="text-xs px-2.5 py-1 rounded-lg bg-white border border-slate-300 cursor-pointer"
              >
                Full Month ({metrics.totalCycleDays}d)
              </button>
              <button
                type="button"
                onClick={() => applyEditVarPreset(20)}
                className="text-xs px-2.5 py-1 rounded-lg bg-white border border-slate-300 cursor-pointer"
              >
                20 Days
              </button>
              <button
                type="button"
                onClick={() => applyEditVarPreset(15)}
                className="text-xs px-2.5 py-1 rounded-lg bg-white border border-slate-300 cursor-pointer"
              >
                15 Days
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Start Date</label>
                <input
                  type="date"
                  min={selectedPlan.cycle_start_date}
                  max={selectedPlan.cycle_end_date}
                  value={editVarStart}
                  onChange={(e) => {
                    setEditVarStart(e.target.value)
                    if (e.target.value > editVarEnd) setEditVarEnd(e.target.value)
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">End Date</label>
                <input
                  type="date"
                  min={editVarStart}
                  max={selectedPlan.cycle_end_date}
                  value={editVarEnd}
                  onChange={(e) => setEditVarEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={varRangeBusy}
              className="rounded-lg bg-slate-900 text-white px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              {varRangeBusy ? 'Saving...' : 'Update Variable Window'}
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Planned Variable</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {formatINR(metrics.plannedVariablePool)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Available Cash Funded</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {formatINR(metrics.variableAvailableCash)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Spent So Far</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {formatINR(metrics.totalRegularSpent)}
            </p>
          </div>
          <div
            className={`rounded-xl border p-3 ${
              metrics.variableRemainingCash < 0
                ? 'bg-red-50 border-red-200'
                : 'bg-emerald-50 border-emerald-200'
            }`}
          >
            <p className="text-xs text-slate-600">Remaining Variable</p>
            <p
              className={`font-semibold mt-0.5 ${
                metrics.variableRemainingCash < 0 ? 'text-red-700' : 'text-emerald-800'
              }`}
            >
              {formatINR(metrics.variableRemainingCash)}
            </p>
          </div>
        </div>

        {!metrics.isLegacy && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Current Cash Runway:</strong>{' '}
              {metrics.runwayDays > 0
                ? `Covers ~${metrics.runwayDays} day${metrics.runwayDays === 1 ? '' : 's'}${
                    metrics.runwayUntilDate ? ` (until ${formatDateShort(metrics.runwayUntilDate)})` : ''
                  }`
                : 'No Variable cash left — add an installment or transfer from Fixed.'}
            </span>
            {metrics.netTransferToVariable !== 0 && (
              <span className="text-slate-500">
                Net transfer: {metrics.netTransferToVariable > 0 ? '+' : ''}
                {formatINR(metrics.netTransferToVariable)}
              </span>
            )}
          </div>
        )}

        {/* Extra Top-up Form (adds on top of monthly budget directly into Variable) */}
        {!selectedPlan.is_closed && (
          <form onSubmit={handleAddTopup} className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-700">
              Extra Top-Up (bonus money outside planned budget → adds directly to Variable)
            </p>
            {topupErr && <p className="text-xs text-red-600">{topupErr}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="number"
                min="1"
                step="0.01"
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                placeholder="Extra amount (₹)"
                className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={topupNote}
                onChange={(e) => setTopupNote(e.target.value)}
                placeholder="Source / note (e.g. Gift, Freelance)"
                className="sm:col-span-5 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={topupBusy}
                className="sm:col-span-3 rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {topupBusy ? 'Adding...' : 'Add Extra Top-Up'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* SECTION 2: FIXED EXPENSES */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-700" />
            <h3 className="font-semibold text-slate-900">2. Fixed Expenses (Full Month)</h3>
          </div>
          {metrics.overdueFixedCount > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
              <AlertTriangle className="w-3.5 h-3.5" />
              {metrics.overdueFixedCount} Due
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Planned Fixed Total</p>
            <p className="font-semibold text-slate-900 mt-0.5">{formatINR(metrics.totalFixed)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Allocated Cash</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {formatINR(metrics.fixedAvailableBudget)}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
            <p className="text-xs text-emerald-700">Paid So Far</p>
            <p className="font-semibold text-emerald-900 mt-0.5">
              {formatINR(metrics.fixedPaidTotal)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Available to Pay</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {formatINR(metrics.fixedRemainingCash)}
            </p>
          </div>
        </div>

        {fixedErr && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {fixedErr}
          </div>
        )}

        {metrics.fixedStatuses.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">No fixed expenses added for this month.</p>
        ) : (
          <div className="space-y-2">
            {metrics.fixedStatuses.map((item) => {
              const info = item.statusInfo
              const isEditing = editingFixedId === item.id

              if (isEditing) {
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-300 bg-slate-50 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={editFixedTitle}
                      onChange={(e) => setEditFixedTitle(e.target.value)}
                      className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={editFixedAmount}
                      onChange={(e) => setEditFixedAmount(e.target.value)}
                      className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <input
                      type="date"
                      min={selectedPlan.cycle_start_date}
                      max={selectedPlan.cycle_end_date}
                      value={editFixedDue}
                      onChange={(e) => setEditFixedDue(e.target.value)}
                      className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <div className="sm:col-span-2 flex gap-1 justify-end">
                      <button
                        type="button"
                        disabled={fixedBusy}
                        onClick={() => handleSaveFixedEdit(item.id)}
                        className="p-1.5 rounded-lg bg-slate-900 text-white cursor-pointer"
                        title="Save"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingFixedId(null)}
                        className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-600 cursor-pointer"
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
                  key={item.id}
                  className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    info.status === 'due'
                      ? 'border-red-200 bg-red-50/40'
                      : info.status === 'paid'
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm text-slate-900">{item.title}</span>
                      <span className="text-sm font-semibold text-slate-900">
                        {formatINR(item.amount)}
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          info.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : info.status === 'due'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {info.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Due date: {formatDateShort(item.due_date || selectedPlan.cycle_start_date)}
                      {!item.is_paid && !info.canToggle && (
                        <span className="text-red-600 ml-2">
                          (Need {formatINR(round2(item.amount - metrics.fixedRemainingCash))} more
                          in Fixed)
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={fixedBusy || !info.canToggle || selectedPlan.is_closed}
                      onClick={() => handleTogglePaid(item)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        item.is_paid
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                      title={
                        info.isLocked
                          ? 'Locked after 24 hours'
                          : !info.canToggle
                            ? 'Not enough cash in Fixed Expenses'
                            : item.is_paid
                              ? 'Undo Paid (within 24h)'
                              : 'Mark as Paid'
                      }
                    >
                      {info.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                      <span>{item.is_paid ? (info.isLocked ? 'Locked' : 'Paid') : 'Mark Paid'}</span>
                    </button>

                    {!info.isLocked && !selectedPlan.is_closed && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFixedId(item.id)
                            setEditFixedTitle(item.title)
                            setEditFixedAmount(String(item.amount))
                            setEditFixedDue(item.due_date || selectedPlan.cycle_start_date)
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="Edit fixed expense"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFixed(item.id)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete fixed expense"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Add Fixed Expense Form */}
        {!selectedPlan.is_closed && (
          <form onSubmit={handleAddFixed} className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-700">Add Fixed Expense</p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newFixedTitle}
                onChange={(e) => setNewFixedTitle(e.target.value)}
                placeholder="Title (e.g. Tuition Fee)"
                className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                min="1"
                step="0.01"
                value={newFixedAmount}
                onChange={(e) => setNewFixedAmount(e.target.value)}
                placeholder="Amount (₹)"
                className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="date"
                min={selectedPlan.cycle_start_date}
                max={selectedPlan.cycle_end_date}
                value={newFixedDue}
                onChange={(e) => setNewFixedDue(e.target.value)}
                className="sm:col-span-3 rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={fixedBusy}
                className="sm:col-span-2 rounded-lg bg-slate-900 text-white px-3 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                Add
              </button>
            </div>
          </form>
        )}
      </div>

      {/* History: Installments, Top-ups & Bucket Transfers */}
      {(installments.length > 0 || topups.length > 0 || transfers.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h3 className="font-semibold text-slate-900 text-sm">Funding &amp; Transfer History</h3>

          {installments.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Budget Installments</p>
              {installments.map((inst) => (
                <div
                  key={inst.id}
                  className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{formatINR(inst.amount)}</span>
                    <span className="text-slate-500 ml-2">
                      {formatDateShort(inst.received_date)} ·{' '}
                      {inst.is_advance ? 'Advance Budget' : `${inst.split_mode} split`}
                      {inst.note ? ` · ${inst.note}` : ''}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    Emg {formatINR(inst.emergency_alloc)} · Fixed {formatINR(inst.fixed_alloc)} ·
                    Var {formatINR(inst.variable_alloc)}
                    {Number(inst.excess_advance) > 0 && (
                      <span className="text-blue-700 ml-1">
                        (+{formatINR(inst.excess_advance)} Adv)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {topups.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Extra Top-Ups (Variable)</p>
              {topups.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl bg-emerald-50/50 border border-emerald-100 px-3.5 py-2 text-xs flex justify-between"
                >
                  <span className="font-semibold text-emerald-800">+{formatINR(t.total_amount)}</span>
                  <span className="text-slate-600">{t.note || 'Extra Top-Up'}</span>
                </div>
              ))}
            </div>
          )}

          {transfers.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Bucket Transfers (from Settings)</p>
              {transfers.map((tr) => (
                <div
                  key={tr.id}
                  className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2 text-xs flex justify-between"
                >
                  <span className="font-medium text-slate-800 capitalize">
                    {tr.from_bucket} → {tr.to_bucket}: <strong>{formatINR(tr.amount)}</strong>
                  </span>
                  <span className="text-slate-500">{tr.note || 'Transfer'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}