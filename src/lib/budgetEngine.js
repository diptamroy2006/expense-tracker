export const EXPENSE_CATEGORIES = [
  'Food',
  'Travel',
  'Groceries',
  'Bills & Recharge',
  'Shopping',
  'Academics / Books',
  'Health',
  'Hangouts',
  'Other',
]

export function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100
}

export function formatINR(value) {
  const num = round2(value)
  const sign = num < 0 ? '-' : ''
  const abs = Math.abs(num)
  const hasDecimals = abs % 1 !== 0
  return (
    sign +
    '₹' +
    abs.toLocaleString('en-IN', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    })
  )
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

export function getIstToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const y = parts.find((p) => p.type === 'year').value
  const m = parts.find((p) => p.type === 'month').value
  const d = parts.find((p) => p.type === 'day').value
  return `${y}-${m}-${d}`
}

function parseYmd(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function toYmd(dateObj) {
  return `${dateObj.getUTCFullYear()}-${pad2(dateObj.getUTCMonth() + 1)}-${pad2(
    dateObj.getUTCDate()
  )}`
}

export function addDays(ymd, days) {
  const dt = parseYmd(ymd)
  dt.setUTCDate(dt.getUTCDate() + days)
  return toYmd(dt)
}

export function daysBetweenInclusive(startYmd, endYmd) {
  if (!startYmd || !endYmd) return 0
  const start = parseYmd(startYmd)
  const end = parseYmd(endYmd)
  const diff = Math.round((end - start) / 86400000)
  return Math.max(0, diff + 1)
}

export function formatDateShort(ymd) {
  if (!ymd) return ''
  const dt = parseYmd(ymd)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt)
}

export function formatMonthYear(ymd) {
  if (!ymd) return ''
  const dt = parseYmd(ymd)
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt)
}

export function formatCycleLabel(startYmd, endYmd) {
  if (!startYmd || !endYmd) return ''
  const s = parseYmd(startYmd)
  const e = parseYmd(endYmd)
  const isFullCalendarMonth =
    s.getUTCDate() === 1 &&
    s.getUTCFullYear() === e.getUTCFullYear() &&
    s.getUTCMonth() === e.getUTCMonth() &&
    e.getUTCDate() === new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate()

  if (isFullCalendarMonth) {
    return formatMonthYear(startYmd)
  }

  const sPart = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(s)
  const ePart = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(e)
  return `${sPart} – ${ePart}`
}

export function getMonthBounds(year, month1To12) {
  const y = Number(year)
  const m = Number(month1To12)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const startDate = `${y}-${pad2(m)}-01`
  const endDate = `${y}-${pad2(m)}-${pad2(lastDay)}`
  return {
    startDate,
    endDate,
    totalDays: lastDay,
    editDeadlineAfterEnd: addDays(endDate, 1),
    lockDate: addDays(endDate, 2),
  }
}

export function getCycleForDate(ymd, startDay = 1) {
  const sDay = Math.min(28, Math.max(1, Number(startDay) || 1))
  const [year, month, day] = String(ymd).split('-').map(Number)

  if (sDay === 1) {
    return getMonthBounds(year, month)
  }

  let startDate
  let endDate
  if (day >= sDay) {
    const nextMonth = month === 12 ? 1 : month + 1
    const nextYear = month === 12 ? year + 1 : year
    startDate = `${year}-${pad2(month)}-${pad2(sDay)}`
    endDate = `${nextYear}-${pad2(nextMonth)}-${pad2(sDay - 1)}`
  } else {
    const prevMonth = month === 1 ? 12 : month - 1
    const prevYear = month === 1 ? year - 1 : year
    startDate = `${prevYear}-${pad2(prevMonth)}-${pad2(sDay)}`
    endDate = `${year}-${pad2(month)}-${pad2(sDay - 1)}`
  }

  return {
    startDate,
    endDate,
    totalDays: daysBetweenInclusive(startDate, endDate),
    editDeadlineAfterEnd: addDays(endDate, 1),
    lockDate: addDays(endDate, 2),
  }
}

export function canUserEditExpense(expenseDateYmd, todayYmd = getIstToday()) {
  if (!expenseDateYmd) return false
  const editCutoff = addDays(expenseDateYmd, 1)
  return expenseDateYmd <= todayYmd && todayYmd <= editCutoff
}

// Strict 24-hour lock timer on fixed expense Paid toggle
export function isFixedPaidLocked(paidAtIso, nowMs = Date.now()) {
  if (!paidAtIso) return false
  const paidMs = new Date(paidAtIso).getTime()
  if (Number.isNaN(paidMs)) return false
  return nowMs - paidMs > 24 * 60 * 60 * 1000
}

export function getFixedExpenseStatus(fixedItem, remainingFixedCash, todayYmd = getIstToday()) {
  const dueDate = fixedItem.due_date || todayYmd
  const isPaid = Boolean(fixedItem.is_paid)
  const isLocked = isPaid && isFixedPaidLocked(fixedItem.paid_at)
  const canAfford = round2(remainingFixedCash) >= round2(fixedItem.amount)

  if (isPaid) {
    return {
      status: 'paid',
      overdueDays: 0,
      isLocked,
      canToggle: !isLocked,
      label: isLocked ? 'Paid (Locked)' : 'Paid',
    }
  }

  const diffDays = daysBetweenInclusive(dueDate, todayYmd) - 1
  if (dueDate <= todayYmd) {
    return {
      status: 'due',
      overdueDays: Math.max(0, diffDays),
      isLocked: false,
      canToggle: canAfford,
      label: diffDays <= 0 ? 'Due today' : `Due for ${diffDays} day${diffDays === 1 ? '' : 's'}`,
    }
  }

  return {
    status: 'upcoming',
    overdueDays: 0,
    isLocked: false,
    canToggle: canAfford,
    label: `Due ${formatDateShort(dueDate)}`,
  }
}

export function getAllDatesInCycle(startYmd, endYmd) {
  if (!startYmd || !endYmd || startYmd > endYmd) return []
  const dates = []
  let current = startYmd
  while (current <= endYmd) {
    dates.push(current)
    current = addDays(current, 1)
  }
  return dates
}

/**
 * Automatic installment split engine:
 * 1. Cap usable cash at remaining planned budget; excess goes to Next Month Advance Budget.
 * 2. Fill Emergency Vault target first.
 * 3. Walk forward day-by-day through the month:
 *    - Fund Fixed Expenses as their due dates arrive (only if remaining cash covers the bill).
 *    - Fund Variable Expenses day-by-day at the plan-anchored daily rate.
 * 4. If cash still remains after Variable hits 100%, route it to remaining Fixed (or vice versa).
 */
export function computeAutoInstallmentSplit({
  amount,
  plan,
  fixedExpenses = [],
  existingInstallments = [],
}) {
  const incoming = round2(amount)
  if (!plan || incoming <= 0) {
    return {
      usableAmount: 0,
      emergencyAlloc: 0,
      fixedAlloc: 0,
      variableAlloc: 0,
      excessAdvance: 0,
    }
  }

  const baseBudget = round2(plan.base_budget)
  const emgTarget = round2(plan.initial_emergency_reserve)

  const alreadyTowardPlan = round2(
    existingInstallments.reduce(
      (sum, item) => sum + Number(item.amount || 0) - Number(item.excess_advance || 0),
      0
    )
  )
  const remainingPlanCapacity = Math.max(0, round2(baseBudget - alreadyTowardPlan))
  const usableAmount = round2(Math.min(incoming, remainingPlanCapacity))
  const excessAdvance = round2(Math.max(0, incoming - usableAmount))

  if (usableAmount <= 0) {
    return {
      usableAmount: 0,
      emergencyAlloc: 0,
      fixedAlloc: 0,
      variableAlloc: 0,
      excessAdvance,
    }
  }

  const emgFundedSoFar = round2(
    existingInstallments.reduce((sum, i) => sum + Number(i.emergency_alloc || 0), 0)
  )
  const fixedFundedSoFar = round2(
    existingInstallments.reduce((sum, i) => sum + Number(i.fixed_alloc || 0), 0)
  )
  const varFundedSoFar = round2(
    existingInstallments.reduce((sum, i) => sum + Number(i.variable_alloc || 0), 0)
  )

  // Step 1: Emergency Vault first
  const emgNeed = Math.max(0, round2(emgTarget - emgFundedSoFar))
  const emergencyAlloc = round2(Math.min(usableAmount, emgNeed))
  let remCash = round2(usableAmount - emergencyAlloc)

  // Step 2: Prepare Fixed and Variable schedules
  const sortedFixed = [...fixedExpenses].sort((a, b) => {
    const da = a.due_date || plan.cycle_start_date
    const db = b.due_date || plan.cycle_start_date
    if (da !== db) return da.localeCompare(db)
    return String(a.created_at || '').localeCompare(String(b.created_at || ''))
  })

  const totalPlannedFixed = round2(
    sortedFixed.reduce((sum, f) => sum + Number(f.amount || 0), 0)
  )
  const plannedVariable = Math.max(0, round2(baseBudget - emgTarget - totalPlannedFixed))

  const varStart = plan.variable_start_date || plan.cycle_start_date
  const varEnd = plan.variable_end_date || plan.cycle_end_date
  const varDaysCount = Math.max(1, daysBetweenInclusive(varStart, varEnd))
  const plannedDailyCap = plannedVariable / varDaysCount

  // Determine which fixed bills were already funded by prior installments
  let priorFixedLeft = fixedFundedSoFar
  const billStates = sortedFixed.map((f) => {
    const amt = round2(f.amount)
    if (priorFixedLeft >= amt - 0.005) {
      priorFixedLeft = round2(Math.max(0, priorFixedLeft - amt))
      return {
        dueDate: f.due_date || plan.cycle_start_date,
        remainingNeeded: 0,
        funded: true,
      }
    }
    const need = round2(amt - priorFixedLeft)
    priorFixedLeft = 0
    return {
      dueDate: f.due_date || plan.cycle_start_date,
      remainingNeeded: need,
      funded: false,
    }
  })

  let fixedAlloc = 0
  let variableAlloc = 0
  let varNeedRemaining = Math.max(0, round2(plannedVariable - varFundedSoFar))
  let priorVarToSkip = varFundedSoFar

  // Step 3: Walk day-by-day through the cycle
  const cycleDates = getAllDatesInCycle(plan.cycle_start_date, plan.cycle_end_date)

  for (let idx = 0; idx < cycleDates.length; idx++) {
    if (remCash <= 0.004) break
    const day = cycleDates[idx]
    const isLastDay = idx === cycleDates.length - 1

    // Check fixed bills due on or before this day (catch any late-dated bills on last day)
    for (const bill of billStates) {
      if (bill.funded) continue
      if (bill.dueDate <= day || isLastDay) {
        if (remCash + 0.005 >= bill.remainingNeeded) {
          const take = round2(Math.min(remCash, bill.remainingNeeded))
          fixedAlloc = round2(fixedAlloc + take)
          remCash = round2(remCash - take)
          bill.remainingNeeded = 0
          bill.funded = true
        }
      }
    }

    // Fund Variable for this day if inside custom Variable window
    if (remCash > 0.004 && varNeedRemaining > 0.004 && day >= varStart && day <= varEnd) {
      if (priorVarToSkip >= plannedDailyCap - 0.004) {
        priorVarToSkip = Math.max(0, priorVarToSkip - plannedDailyCap)
      } else {
        const dayNeed = Math.max(0, plannedDailyCap - priorVarToSkip)
        priorVarToSkip = 0
        const take = round2(Math.min(remCash, dayNeed, varNeedRemaining))
        variableAlloc = round2(variableAlloc + take)
        varNeedRemaining = round2(Math.max(0, varNeedRemaining - take))
        remCash = round2(Math.max(0, remCash - take))
      }
    }
  }

  // Step 4: Route any remaining cash after walking all days
  if (remCash > 0.004) {
    const fixedCapLeft = Math.max(0, round2(totalPlannedFixed - fixedFundedSoFar - fixedAlloc))
    if (fixedCapLeft > 0) {
      const addFixed = round2(Math.min(remCash, fixedCapLeft))
      fixedAlloc = round2(fixedAlloc + addFixed)
      remCash = round2(remCash - addFixed)
    }
  }

  if (remCash > 0.004) {
    variableAlloc = round2(variableAlloc + remCash)
    remCash = 0
  }

  return {
    usableAmount,
    emergencyAlloc,
    fixedAlloc,
    variableAlloc,
    excessAdvance,
  }
}

export function calculateSettlement({
  remainingVariable,
  remainingFixed = 0,
  rawEmergencyBalance,
  excessAdvance = 0,
  isLegacy = false,
}) {
  const remVar = round2(remainingVariable)
  const remFixed = Math.max(0, round2(remainingFixed))
  const emg = round2(rawEmergencyBalance)
  const excess = Math.max(0, round2(excessAdvance))

  if (remVar < 0) {
    const overspend = Math.abs(remVar)
    const maxRescue = round2(Math.max(0, emg) * 0.5)
    const rescueUsed = round2(Math.min(overspend, maxRescue))

    return {
      rescueUsed,
      finalPoolRollover: round2(remVar + rescueUsed),
      finalEmergencyCarry: round2(emg - rescueUsed),
      finalAdvanceBudget: isLegacy ? 0 : round2(excess + remFixed),
    }
  }

  if (isLegacy) {
    return {
      rescueUsed: 0,
      finalPoolRollover: remVar,
      finalEmergencyCarry: emg,
      finalAdvanceBudget: 0,
    }
  }

  return {
    rescueUsed: 0,
    finalPoolRollover: 0,
    finalEmergencyCarry: emg,
    finalAdvanceBudget: round2(remVar + remFixed + excess),
  }
}

export function calculatePlanMetrics({
  plan,
  fixedExpenses = [],
  installments = [],
  topups = [],
  transfers = [],
  expenses = [],
  todayYmd = getIstToday(),
  liveRollover = null,
}) {
  if (!plan) return null

  const isLegacy = plan.funding_mode === 'legacy'
  const baseBudget = round2(plan.base_budget)
  const initialEmergencyReserve = round2(plan.initial_emergency_reserve)

  const prevPoolRollover = round2(
    liveRollover ? liveRollover.poolRollover : plan.prev_pool_rollover
  )
  const prevEmergencyCarry = round2(
    liveRollover ? liveRollover.emergencyCarry : plan.prev_emergency_carry
  )
  const prevAdvanceBudget = round2(
    liveRollover ? liveRollover.advanceBudget : plan.prev_advance_budget
  )

  const initialFixedTotal = round2(
    fixedExpenses
      .filter((f) => !f.is_mid_month)
      .reduce((sum, f) => sum + Number(f.amount || 0), 0)
  )
  const midMonthFixedTotal = round2(
    fixedExpenses
      .filter((f) => f.is_mid_month)
      .reduce((sum, f) => sum + Number(f.amount || 0), 0)
  )
  const totalFixed = round2(initialFixedTotal + midMonthFixedTotal)

  const fixedPaidTotal = round2(
    fixedExpenses
      .filter((f) => f.is_paid)
      .reduce((sum, f) => sum + Number(f.amount || 0), 0)
  )

  // Extra top-ups (100% into Variable for new plans; legacy uses old split columns)
  const totalTopups = round2(
    topups.reduce((sum, t) => sum + Number(t.total_amount || 0), 0)
  )
  const topupEmergencyShare = isLegacy
    ? round2(topups.reduce((sum, t) => sum + Number(t.emergency_share || 0), 0))
    : 0
  const topupSpendableShare = isLegacy
    ? round2(topups.reduce((sum, t) => sum + Number(t.spendable_share || 0), 0))
    : totalTopups

  // Transfers strictly between Variable <-> Fixed
  const transfersToFixed = round2(
    transfers
      .filter((t) => t.to_bucket === 'fixed')
      .reduce((sum, t) => sum + Number(t.amount || 0), 0)
  )
  const transfersToVariable = round2(
    transfers
      .filter((t) => t.to_bucket === 'variable')
      .reduce((sum, t) => sum + Number(t.amount || 0), 0)
  )
  const netTransferToFixed = round2(transfersToFixed - transfersToVariable)
  const netTransferToVariable = round2(transfersToVariable - transfersToFixed)

  // Installment totals
  const totalReceived = isLegacy
    ? baseBudget
    : round2(installments.reduce((sum, i) => sum + Number(i.amount || 0), 0))
  const excessAdvance = isLegacy
    ? 0
    : round2(installments.reduce((sum, i) => sum + Number(i.excess_advance || 0), 0))
  const receivedTowardPlan = round2(Math.min(baseBudget, totalReceived - excessAdvance))
  const remainingToReceive = Math.max(0, round2(baseBudget - totalReceived))

  const emergencyFunded = isLegacy
    ? initialEmergencyReserve
    : round2(installments.reduce((sum, i) => sum + Number(i.emergency_alloc || 0), 0))
  const fixedFunded = isLegacy
    ? totalFixed
    : round2(installments.reduce((sum, i) => sum + Number(i.fixed_alloc || 0), 0))
  const variableFunded = isLegacy
    ? Math.max(0, round2(baseBudget - totalFixed - initialEmergencyReserve))
    : round2(installments.reduce((sum, i) => sum + Number(i.variable_alloc || 0), 0))

  // Daily expenses
  const regularExpenses = expenses.filter(
    (e) => e.expense_type === 'regular' && !e.is_zero_spend
  )
  const emergencyExpenses = expenses.filter((e) => e.expense_type === 'emergency')

  const totalRegularSpent = round2(
    regularExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
  )
  const totalEmergencySpent = round2(
    emergencyExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
  )

  // Bucket balances
  const negativeCarryDeduction = isLegacy ? prevPoolRollover : Math.min(0, prevPoolRollover)

  const plannedVariablePool = round2(
    baseBudget -
      totalFixed -
      initialEmergencyReserve +
      topupSpendableShare +
      netTransferToVariable +
      negativeCarryDeduction
  )

  const variableAvailableCash = isLegacy
    ? plannedVariablePool
    : round2(
        variableFunded +
          topupSpendableShare +
          netTransferToVariable +
          negativeCarryDeduction
      )

  const variableRemainingCash = round2(variableAvailableCash - totalRegularSpent)

  const fixedAvailableBudget = round2(fixedFunded + netTransferToFixed)
  const fixedRemainingCash = round2(fixedAvailableBudget - fixedPaidTotal)
  const fixedPlannedRemainingToPay = round2(totalFixed - fixedPaidTotal)

  const rawEmergencyBalance = round2(
    prevEmergencyCarry + emergencyFunded + topupEmergencyShare - totalEmergencySpent
  )

  // Fixed statuses & overdue count
  const fixedStatuses = fixedExpenses.map((f) => ({
    ...f,
    statusInfo: getFixedExpenseStatus(f, fixedRemainingCash, todayYmd),
  }))
  const overdueFixedCount = fixedStatuses.filter((f) => f.statusInfo.status === 'due').length

  // Date & Variable-window calculations
  const totalCycleDays = daysBetweenInclusive(plan.cycle_start_date, plan.cycle_end_date)
  const variableStartDate = plan.variable_start_date || plan.cycle_start_date
  const variableEndDate = plan.variable_end_date || plan.cycle_end_date
  const totalVariableDays = Math.max(1, daysBetweenInclusive(variableStartDate, variableEndDate))

  const isTodayInCycle =
    todayYmd >= plan.cycle_start_date && todayYmd <= plan.cycle_end_date
  const isTodayInVariable =
    todayYmd >= variableStartDate && todayYmd <= variableEndDate

  const effectiveVarDay = isTodayInVariable
    ? todayYmd
    : todayYmd < variableStartDate
      ? variableStartDate
      : variableEndDate

  const daysElapsed =
    todayYmd < variableStartDate
      ? 0
      : daysBetweenInclusive(variableStartDate, effectiveVarDay)

  const daysRemainingIncludingToday = isTodayInVariable
    ? daysBetweenInclusive(todayYmd, variableEndDate)
    : todayYmd < variableStartDate
      ? totalVariableDays
      : 0

  const spentBeforeToday = round2(
    regularExpenses
      .filter((e) => e.expense_date < todayYmd)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0)
  )
  const spentToday = round2(
    regularExpenses
      .filter((e) => e.expense_date === todayYmd)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0)
  )
  const emergencySpentToday = round2(
    emergencyExpenses
      .filter((e) => e.expense_date === todayYmd)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0)
  )
  const hasZeroSpendToday = expenses.some(
    (e) => e.expense_date === todayYmd && e.is_zero_spend
  )

  // Plan-anchored daily cap vs. dynamic today cap
  const plannedDailyCap =
    plannedVariablePool <= 0 ? 0 : round2(plannedVariablePool / totalVariableDays)

  const poolStartOfToday = round2(plannedVariablePool - spentBeforeToday)
  const cashStartOfToday = round2(variableAvailableCash - spentBeforeToday)
  const planDynamicCap =
    !isTodayInVariable || poolStartOfToday <= 0 || daysRemainingIncludingToday <= 0
      ? 0
      : round2(poolStartOfToday / daysRemainingIncludingToday)

  // Today's spendable cap is capped by actual variable cash available in hand
  const todayCap = isLegacy
    ? planDynamicCap
    : !isTodayInVariable || cashStartOfToday <= 0
      ? 0
      : round2(Math.min(planDynamicCap, cashStartOfToday))

  const todayRemaining = round2(todayCap - spentToday)

  // Cash-in-hand Runway calculation (extends automatically when user spends less than planned)
  let runwayDays = 0
  let runwayFullDays = 0
  let runwayUntilDate = null

  if (variableRemainingCash > 0 && daysRemainingIncludingToday > 0) {
    if (plannedDailyCap > 0) {
      const exactDays = variableRemainingCash / plannedDailyCap
      runwayDays = Math.min(daysRemainingIncludingToday, round2(exactDays))
      runwayFullDays = Math.min(
        daysRemainingIncludingToday,
        Math.floor((variableRemainingCash + 0.005) / plannedDailyCap)
      )
    } else {
      runwayDays = daysRemainingIncludingToday
      runwayFullDays = daysRemainingIncludingToday
    }

    const runwayAnchor = isTodayInVariable ? todayYmd : variableStartDate
    if (runwayFullDays > 0) {
      const candidateEnd = addDays(runwayAnchor, runwayFullDays - 1)
      runwayUntilDate = candidateEnd > variableEndDate ? variableEndDate : candidateEnd
    }
  }

  // Spendable pool & remaining pool (kept compatible with existing tabs)
  const spendablePool = plannedVariablePool
  const remainingPool = variableRemainingCash

  const isOverMonthlyPool = remainingPool < 0
  const monthlyOverspend = isOverMonthlyPool ? round2(Math.abs(remainingPool)) : 0

  const dailyAverageSpend =
    daysElapsed > 0 ? round2(totalRegularSpent / daysElapsed) : 0
  const projectedMonthEndBalance = round2(
    plannedVariablePool - dailyAverageSpend * totalVariableDays
  )

  const upiTotal = round2(
    expenses
      .filter((e) => !e.is_zero_spend && e.payment_mode === 'UPI')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0)
  )
  const cashTotal = round2(
    expenses
      .filter((e) => !e.is_zero_spend && e.payment_mode === 'Cash')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0)
  )

  const settlement = plan.is_closed
    ? {
        rescueUsed: round2(plan.emergency_rescue_used),
        finalPoolRollover: round2(plan.closing_pool_balance),
        finalEmergencyCarry: round2(plan.closing_emergency_balance),
        finalAdvanceBudget: round2(plan.closing_advance_budget),
      }
    : calculateSettlement({
        remainingVariable: variableRemainingCash,
        remainingFixed: fixedRemainingCash,
        rawEmergencyBalance,
        excessAdvance,
        isLegacy,
      })

  return {
    fundingMode: plan.funding_mode || 'installments',
    isLegacy,
    baseBudget,
    initialEmergencyReserve,
    prevPoolRollover,
    prevEmergencyCarry,
    prevAdvanceBudget,
    initialFixedTotal,
    midMonthFixedTotal,
    totalFixed,
    fixedPaidTotal,
    fixedPlannedRemainingToPay,
    fixedFunded,
    fixedAvailableBudget,
    fixedRemainingCash,
    fixedStatuses,
    overdueFixedCount,
    totalTopups,
    topupEmergencyShare,
    topupSpendableShare,
    transfersToFixed,
    transfersToVariable,
    netTransferToFixed,
    netTransferToVariable,
    totalReceived,
    receivedTowardPlan,
    remainingToReceive,
    excessAdvance,
    emergencyFunded,
    variableFunded,
    plannedVariablePool,
    variableAvailableCash,
    variableRemainingCash,
    spendablePool,
    totalRegularSpent,
    totalEmergencySpent,
    remainingPool,
    rawEmergencyBalance,
    totalCycleDays,
    variableStartDate,
    variableEndDate,
    totalVariableDays,
    daysElapsed,
    daysRemainingIncludingToday,
    isTodayInCycle,
    isTodayInVariable,
    spentBeforeToday,
    spentToday,
    emergencySpentToday,
    hasZeroSpendToday,
    plannedDailyCap,
    todayCap,
    todayRemaining,
    runwayDays,
    runwayFullDays,
    runwayUntilDate,
    isOverMonthlyPool,
    monthlyOverspend,
    dailyAverageSpend,
    projectedMonthEndBalance,
    upiTotal,
    cashTotal,
    settlement,
  }
}