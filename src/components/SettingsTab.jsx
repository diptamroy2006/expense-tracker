import { useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Plus,
  Trash2,
  User,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  formatCycleLabel,
  formatINR,
  getIstToday,
  getMonthBounds,
  round2,
} from '../lib/budgetEngine'

function getNextMonthYm() {
  const [y, m] = getIstToday().split('-').map(Number)
  const nextY = m === 12 ? y + 1 : y
  const nextM = m === 12 ? 1 : m + 1
  return `${nextY}-${String(nextM).padStart(2, '0')}`
}

export default function SettingsTab({ profile, tracker, onDeletionRequested }) {
  const selectedPlan = tracker?.selectedPlan || null
  const metrics = tracker?.metrics || null
  const transfers = tracker?.transfers || []

  // Expandable sections
  const [transferOpen, setTransferOpen] = useState(false)
  const [calcOpen, setCalcOpen] = useState(false)

  // Transfer Money state (Variable <-> Fixed)
  const [fromBucket, setFromBucket] = useState('variable')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferNote, setTransferNote] = useState('')
  const [transferBusy, setTransferBusy] = useState(false)
  const [transferErr, setTransferErr] = useState('')
  const [transferSuccess, setTransferSuccess] = useState('')

  // Next-Month Budget Calculator state
  const [calcYm, setCalcYm] = useState(getNextMonthYm)
  const calcMonthBounds = useMemo(() => {
    const [y, m] = calcYm.split('-').map(Number)
    return getMonthBounds(y, m)
  }, [calcYm])
  const [calcDaysMode, setCalcDaysMode] = useState('full') // 'full' | '20' | '15' | 'custom'
  const [calcCustomDays, setCalcCustomDays] = useState('30')
  const [calcDailySpend, setCalcDailySpend] = useState('')
  const [calcEmergency, setCalcEmergency] = useState('0')
  const [calcFixedItems, setCalcFixedItems] = useState([{ title: '', amount: '' }])

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')

  // Delete request state
  const [deleteReason, setDeleteReason] = useState('')
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [delBusy, setDelBusy] = useState(false)
  const [delError, setDelError] = useState('')

  // Transfer derived values
  const toBucket = fromBucket === 'variable' ? 'fixed' : 'variable'
  const varAvail = Math.max(0, round2(metrics?.variableRemainingCash || 0))
  const fixedAvail = Math.max(0, round2(metrics?.fixedRemainingCash || 0))
  const maxTransferable = fromBucket === 'variable' ? varAvail : fixedAvail

  // Calculator derived values
  const calcActiveDays = useMemo(() => {
    if (calcDaysMode === 'full') return calcMonthBounds.totalDays
    if (calcDaysMode === '20') return Math.min(20, calcMonthBounds.totalDays)
    if (calcDaysMode === '15') return Math.min(15, calcMonthBounds.totalDays)
    const parsed = Math.max(1, Math.min(calcMonthBounds.totalDays, Number(calcCustomDays) || 1))
    return parsed
  }, [calcDaysMode, calcCustomDays, calcMonthBounds.totalDays])

  const calcFixedTotal = useMemo(
    () =>
      round2(
        calcFixedItems.reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0)
      ),
    [calcFixedItems]
  )
  const calcVariableTotal = round2(Math.max(0, Number(calcDailySpend) || 0) * calcActiveDays)
  const calcEmergencyTotal = round2(Math.max(0, Number(calcEmergency) || 0))
  const calcGrandTotal = round2(calcFixedTotal + calcVariableTotal + calcEmergencyTotal)
  const estAdvanceCarry = Math.max(0, round2(metrics?.settlement?.finalAdvanceBudget || 0))
  const calcNetToArrange = Math.max(0, round2(calcGrandTotal - estAdvanceCarry))

  async function handleTransferSubmit(e) {
    e.preventDefault()
    setTransferErr('')
    setTransferSuccess('')

    if (!tracker || !selectedPlan) {
      setTransferErr('Create or select a monthly plan first.')
      return
    }
    if (selectedPlan.is_closed) {
      setTransferErr('Cannot transfer money in a closed cycle.')
      return
    }

    const amt = round2(Number(transferAmount) || 0)
    if (amt <= 0) {
      setTransferErr('Enter a transfer amount greater than 0.')
      return
    }
    if (amt > maxTransferable) {
      setTransferErr(
        `Maximum available in ${fromBucket === 'variable' ? 'Variable' : 'Fixed'} is ${formatINR(maxTransferable)}.`
      )
      return
    }

    setTransferBusy(true)
    const res = await tracker.transferBetweenBuckets({
      fromBucket,
      toBucket,
      amount: amt,
      note: transferNote,
    })
    setTransferBusy(false)

    if (res?.error) {
      setTransferErr(res.error)
      return
    }

    setTransferAmount('')
    setTransferNote('')
    setTransferSuccess(
      `Transferred ${formatINR(amt)} from ${fromBucket === 'variable' ? 'Variable' : 'Fixed'} to ${
        toBucket === 'variable' ? 'Variable' : 'Fixed'
      }.`
    )
  }

  function handleCopyCurrentFixed() {
    const currentFixed = tracker?.fixedExpenses || []
    if (currentFixed.length === 0) return
    setCalcFixedItems(
      currentFixed.map((f) => ({
        title: f.title,
        amount: String(f.amount),
      }))
    )
  }

  async function handlePasswordChange(e) {
    e.preventDefault()
    setPwError('')
    setPwSuccess('')

    if (!currentPassword) {
      setPwError('Enter your current password.')
      return
    }
    if (newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirm password do not match.')
      return
    }
    if (newPassword === currentPassword) {
      setPwError('New password must be different from your current password.')
      return
    }

    setPwBusy(true)

    const { data: userData, error: userErr } = await supabase.auth.getUser()
    const email = userData?.user?.email

    if (userErr || !email) {
      setPwBusy(false)
      setPwError('Session error. Please log out and sign in again.')
      return
    }

    const verifyClient = createClient(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    )

    const { error: verifyErr } = await verifyClient.auth.signInWithPassword({
      email,
      password: currentPassword,
    })

    if (verifyErr) {
      setPwBusy(false)
      setPwError('Current password is incorrect.')
      return
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    })

    setPwBusy(false)

    if (updateErr) {
      setPwError(updateErr.message)
      return
    }

    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPwSuccess('Password changed successfully.')
  }

  function handleOpenDeleteConfirm(e) {
    e.preventDefault()
    setDelError('')
    if (!deleteReason.trim()) {
      setDelError('Please enter a short reason before requesting deletion.')
      return
    }
    setConfirmDeleteOpen(true)
  }

  async function handleSubmitDeleteRequest() {
    setDelBusy(true)
    setDelError('')

    const { error: rpcErr } = await supabase.rpc('request_account_deletion', {
      p_reason: deleteReason.trim(),
    })

    setDelBusy(false)

    if (rpcErr) {
      setDelError(rpcErr.message)
      setConfirmDeleteOpen(false)
      return
    }

    setConfirmDeleteOpen(false)
    await onDeletionRequested()
  }

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Settings</h2>
        <p className="text-sm text-slate-500">
          Transfer funds between buckets, estimate next month&apos;s budget, and manage your
          account.
        </p>
      </div>

      {/* Account Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
          <User className="w-4 h-4 text-slate-500" />
          <span>Profile Details</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Name</p>
            <p className="font-medium text-slate-900 mt-0.5">{profile.full_name}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Mobile ID</p>
            <p className="font-medium text-slate-900 mt-0.5">{profile.mobile_number}</p>
          </div>
        </div>
      </div>

      {/* TRANSFER MONEY (Variable <-> Fixed) */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setTransferOpen((v) => !v)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">Transfer Money</h3>
              <p className="text-xs text-slate-500">
                Move available money between Variable and Fixed expenses.
              </p>
            </div>
          </div>
          {transferOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {transferOpen && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4">
            {!selectedPlan || !metrics ? (
              <p className="text-xs text-slate-500">
                No monthly plan selected. Create a plan in Monthly Plan first.
              </p>
            ) : selectedPlan.is_closed ? (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Selected cycle ({formatCycleLabel(selectedPlan.cycle_start_date, selectedPlan.cycle_end_date)}) is closed. Switch to an active month to transfer funds.
              </p>
            ) : (
              <>
                <p className="text-xs text-slate-500">
                  Active cycle:{' '}
                  <strong className="text-slate-700">
                    {formatCycleLabel(selectedPlan.cycle_start_date, selectedPlan.cycle_end_date)}
                  </strong>
                </p>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <p className="text-xs text-slate-500">Variable Available</p>
                    <p className="font-semibold text-slate-900 mt-0.5">{formatINR(varAvail)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <p className="text-xs text-slate-500">Fixed Available</p>
                    <p className="font-semibold text-slate-900 mt-0.5">{formatINR(fixedAvail)}</p>
                  </div>
                </div>

                {transferErr && (
                  <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                    {transferErr}
                  </div>
                )}
                {transferSuccess && (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{transferSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleTransferSubmit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFromBucket('variable')
                        setTransferErr('')
                      }}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                        fromBucket === 'variable'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Variable → Fixed
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFromBucket('fixed')
                        setTransferErr('')
                      }}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                        fromBucket === 'fixed'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Fixed → Variable
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-5 flex gap-1.5">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        placeholder={`Max ${formatINR(maxTransferable)}`}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setTransferAmount(String(maxTransferable))}
                        disabled={maxTransferable <= 0}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer shrink-0"
                        title="Use full available amount"
                      >
                        All
                      </button>
                    </div>

                    <input
                      type="text"
                      value={transferNote}
                      onChange={(e) => setTransferNote(e.target.value)}
                      placeholder="Note (optional, e.g. For rent)"
                      className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    />

                    <button
                      type="submit"
                      disabled={transferBusy || maxTransferable <= 0}
                      className="sm:col-span-3 rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      {transferBusy ? 'Moving...' : 'Transfer'}
                    </button>
                  </div>
                </form>

                {transfers.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <p className="text-xs font-medium text-slate-500">Recent Transfers</p>
                    {transfers.slice(0, 5).map((tr) => (
                      <div
                        key={tr.id}
                        className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs flex justify-between"
                      >
                        <span className="text-slate-800 capitalize">
                          {tr.from_bucket} → {tr.to_bucket}:{' '}
                          <strong>{formatINR(tr.amount)}</strong>
                        </span>
                        <span className="text-slate-500">{tr.note || 'Transfer'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* NEXT-MONTH BUDGET CALCULATOR */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setCalcOpen((v) => !v)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">Next-Month Budget Calculator</h3>
              <p className="text-xs text-slate-500">
                Estimate how much money you need for next month based on fixed bills and daily
                spending.
              </p>
            </div>
          </div>
          {calcOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {calcOpen && (
          <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">
            {/* Month & Variable Days */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Target Month
                </label>
                <input
                  type="month"
                  value={calcYm}
                  onChange={(e) => setCalcYm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Variable Expense Days ({calcActiveDays} days)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'full', label: `Full (${calcMonthBounds.totalDays}d)` },
                    { id: '20', label: '20d' },
                    { id: '15', label: '15d' },
                    { id: 'custom', label: 'Custom' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCalcDaysMode(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        calcDaysMode === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {calcDaysMode === 'custom' && (
                    <input
                      type="number"
                      min="1"
                      max={calcMonthBounds.totalDays}
                      value={calcCustomDays}
                      onChange={(e) => setCalcCustomDays(e.target.value)}
                      className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Daily Variable & Emergency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Expected Daily Variable Spend (₹/day)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={calcDailySpend}
                  onChange={(e) => setCalcDailySpend(e.target.value)}
                  placeholder="e.g. 120"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Emergency Vault Target (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={calcEmergency}
                  onChange={(e) => setCalcEmergency(e.target.value)}
                  placeholder="e.g. 1500"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            {/* Fixed Expenses List */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Expected Fixed Expenses
                </span>
                <div className="flex gap-1.5">
                  {(tracker?.fixedExpenses?.length || 0) > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyCurrentFixed}
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copy Current Fixed
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setCalcFixedItems((prev) => [...prev, { title: '', amount: '' }])
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Item
                  </button>
                </div>
              </div>

              {calcFixedItems.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={row.title}
                    onChange={(e) =>
                      setCalcFixedItems((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r))
                      )
                    }
                    placeholder="Bill name (e.g. Room Rent)"
                    className="col-span-6 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.amount}
                    onChange={(e) =>
                      setCalcFixedItems((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r))
                      )
                    }
                    placeholder="Amount (₹)"
                    className="col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCalcFixedItems((prev) =>
                        prev.length > 1 ? prev.filter((_, i) => i !== idx) : [{ title: '', amount: '' }]
                      )
                    }
                    className="col-span-2 p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex justify-center cursor-pointer"
                    title="Remove"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Calculation Summary */}
            <div className="rounded-xl bg-slate-900 text-white p-4 space-y-2.5">
              <div className="grid grid-cols-3 gap-2 text-xs text-slate-300">
                <div>
                  <p className="text-slate-400">Fixed</p>
                  <p className="font-semibold text-white mt-0.5">{formatINR(calcFixedTotal)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Variable ({calcActiveDays}d)</p>
                  <p className="font-semibold text-white mt-0.5">{formatINR(calcVariableTotal)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Emergency</p>
                  <p className="font-semibold text-white mt-0.5">{formatINR(calcEmergencyTotal)}</p>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-700 flex items-center justify-between">
                <span className="text-xs text-slate-300">Estimated Total Budget Needed</span>
                <span className="text-lg font-bold text-amber-300">
                  {formatINR(calcGrandTotal)}
                </span>
              </div>

              {estAdvanceCarry > 0 && (
                <div className="flex items-center justify-between text-xs text-emerald-300">
                  <span>Less est. Advance Carryover ({formatINR(estAdvanceCarry)})</span>
                  <span className="font-semibold">
                    Net to arrange: {formatINR(calcNetToArrange)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Change Password */}
      <form
        onSubmit={handlePasswordChange}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-slate-700" />
          <h3 className="font-semibold text-slate-900">Change Password</h3>
        </div>

        {pwError && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
            {pwError}
          </div>
        )}

        {pwSuccess && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{pwSuccess}</span>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                New Password
              </label>
              <input
                type="password"
                minLength={6}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                minLength={6}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={pwBusy}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          {pwBusy ? 'Updating Password...' : 'Update Password'}
        </button>
      </form>

      {/* Request Profile Deletion */}
      <form
        onSubmit={handleOpenDeleteConfirm}
        className="bg-white border border-red-200 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-red-700">
          <Trash2 className="w-4 h-4" />
          <h3 className="font-semibold">Request Profile Deletion</h3>
        </div>

        <p className="text-xs text-slate-600">
          Submitting a deletion request immediately locks your account until Admin approves and
          permanently deletes all your data. If you change your mind before approval, you can log
          in and cancel the request.
        </p>

        {delError && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
            {delError}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Reason for deleting your account
          </label>
          <textarea
            rows={3}
            required
            value={deleteReason}
            onChange={(e) => setDeleteReason(e.target.value)}
            placeholder="Write a short reason..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600"
          />
        </div>

        <button
          type="submit"
          disabled={delBusy}
          className="rounded-lg bg-red-600 text-white px-4 py-2 text-sm font-medium hover:bg-red-700 disabled:opacity-50 cursor-pointer"
        >
          Request to Delete Profile
        </button>
      </form>

      {/* Confirmation Popup */}
      {confirmDeleteOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-slate-900">Confirm Deletion Request?</h4>
                <p className="text-xs text-slate-600 mt-1">
                  Your account will lock right away and be sent to Admin for permanent deletion.
                  You can still cancel it before Admin approves.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={delBusy}
                onClick={() => setConfirmDeleteOpen(false)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="button"
                disabled={delBusy}
                onClick={handleSubmitDeleteRequest}
                className="rounded-lg bg-red-600 text-white px-3.5 py-2 text-xs font-medium hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {delBusy ? 'Submitting...' : 'Yes, Request Deletion'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}