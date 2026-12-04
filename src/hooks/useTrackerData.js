import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  calculatePlanMetrics,
  computeAutoInstallmentSplit,
  getIstToday,
  getMonthBounds,
  isFixedPaidLocked,
  round2,
} from '../lib/budgetEngine'

export function useTrackerData(profile) {
  const userId = profile?.id
  const todayYmd = getIstToday()

  const activeCycle = useMemo(() => {
    const [y, m] = todayYmd.split('-').map(Number)
    return getMonthBounds(y, m)
  }, [todayYmd])

  const [plans, setPlans] = useState([])
  const [selectedCycleStart, setSelectedCycleStart] = useState(activeCycle.startDate)
  const [fixedExpenses, setFixedExpenses] = useState([])
  const [installments, setInstallments] = useState([])
  const [topups, setTopups] = useState([])
  const [transfers, setTransfers] = useState([])
  const [expenses, setExpenses] = useState([])
  const [prevRollover, setPrevRollover] = useState({
    poolRollover: 0,
    emergencyCarry: 0,
    advanceBudget: 0,
    isLive: false,
    hasPrevious: false,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const selectedPlan = useMemo(
    () => plans.find((p) => p.cycle_start_date === selectedCycleStart) || null,
    [plans, selectedCycleStart]
  )

  const computePrevCarryoverForDate = useCallback(
    async (allPlans, targetCycleStart) => {
      // Find latest plan strictly before targetCycleStart (works even across skipped months/years)
      const previousPlans = allPlans
        .filter((p) => p.cycle_start_date < targetCycleStart)
        .sort((a, b) => b.cycle_start_date.localeCompare(a.cycle_start_date))

      const prevPlan = previousPlans[0] || null
      if (!prevPlan) {
        return {
          poolRollover: 0,
          emergencyCarry: 0,
          advanceBudget: 0,
          isLive: false,
          hasPrevious: false,
        }
      }

      if (prevPlan.is_closed) {
        return {
          poolRollover: Number(prevPlan.closing_pool_balance || 0),
          emergencyCarry: Number(prevPlan.closing_emergency_balance || 0),
          advanceBudget: Number(prevPlan.closing_advance_budget || 0),
          isLive: false,
          hasPrevious: true,
        }
      }

      const [pFixed, pInst, pTopups, pTransfers, pExpenses] = await Promise.all([
        supabase.from('fixed_expenses').select('*').eq('plan_id', prevPlan.id),
        supabase.from('budget_installments').select('*').eq('plan_id', prevPlan.id),
        supabase.from('budget_topups').select('*').eq('plan_id', prevPlan.id),
        supabase.from('bucket_transfers').select('*').eq('plan_id', prevPlan.id),
        supabase.from('expenses').select('*').eq('plan_id', prevPlan.id),
      ])

      const prevMetrics = calculatePlanMetrics({
        plan: prevPlan,
        fixedExpenses: pFixed.data || [],
        installments: pInst.data || [],
        topups: pTopups.data || [],
        transfers: pTransfers.data || [],
        expenses: pExpenses.data || [],
        todayYmd,
      })

      return {
        poolRollover: prevMetrics.settlement.finalPoolRollover,
        emergencyCarry: prevMetrics.settlement.finalEmergencyCarry,
        advanceBudget: prevMetrics.settlement.finalAdvanceBudget,
        isLive: true,
        hasPrevious: true,
      }
    },
    [todayYmd]
  )

  const loadPlanDetails = useCallback(
    async (allPlans, targetCycleStart) => {
      const plan = allPlans.find((p) => p.cycle_start_date === targetCycleStart) || null
      const rolloverInfo = await computePrevCarryoverForDate(allPlans, targetCycleStart)
      setPrevRollover(rolloverInfo)

      if (!plan) {
        setFixedExpenses([])
        setInstallments([])
        setTopups([])
        setTransfers([])
        setExpenses([])
        return
      }

      const [fixedRes, instRes, topupRes, transferRes, expRes] = await Promise.all([
        supabase
          .from('fixed_expenses')
          .select('*')
          .eq('plan_id', plan.id)
          .order('due_date', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('budget_installments')
          .select('*')
          .eq('plan_id', plan.id)
          .order('received_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('budget_topups')
          .select('*')
          .eq('plan_id', plan.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('bucket_transfers')
          .select('*')
          .eq('plan_id', plan.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('expenses')
          .select('*')
          .eq('plan_id', plan.id)
          .order('expense_date', { ascending: false })
          .order('created_at', { ascending: false }),
      ])

      if (fixedRes.error) throw fixedRes.error
      if (instRes.error) throw instRes.error
      if (topupRes.error) throw topupRes.error
      if (transferRes.error) throw transferRes.error
      if (expRes.error) throw expRes.error

      setFixedExpenses(fixedRes.data || [])
      setInstallments(instRes.data || [])
      setTopups(topupRes.data || [])
      setTransfers(transferRes.data || [])
      setExpenses(expRes.data || [])
    },
    [computePrevCarryoverForDate]
  )

  const loadAll = useCallback(
    async (cycleStartOverride) => {
      if (!userId) return
      setLoading(true)
      setError('')

      try {
        await supabase.rpc('close_expired_plans', { p_user_id: userId })

        const { data: planRows, error: plansError } = await supabase
          .from('monthly_plans')
          .select('*')
          .eq('user_id', userId)
          .order('cycle_start_date', { ascending: false })

        if (plansError) throw plansError

        const list = planRows || []
        setPlans(list)

        const targetStart = cycleStartOverride || selectedCycleStart
        await loadPlanDetails(list, targetStart)
      } catch (err) {
        setError(err.message || 'Failed to load budget data.')
      } finally {
        setLoading(false)
      }
    },
    [userId, selectedCycleStart, loadPlanDetails]
  )

  useEffect(() => {
    loadAll()
  }, [loadAll])

  async function selectCycle(cycleStart) {
    setSelectedCycleStart(cycleStart)
    setLoading(true)
    setError('')
    try {
      await loadPlanDetails(plans, cycleStart)
    } catch (err) {
      setError(err.message || 'Failed to load selected cycle.')
    } finally {
      setLoading(false)
    }
  }

  async function createMonthlyPlan({
    year,
    month,
    baseBudget,
    initialEmergencyReserve,
    variableStartDate,
    variableEndDate,
    initialFixedList = [],
    initialReceivedAmount = 0,
    initialSplitMode = 'auto',
    initialManualSplit = null,
  }) {
    setError('')

    const bounds = year && month ? getMonthBounds(year, month) : activeCycle

    const existing = plans.find((p) => p.cycle_start_date === bounds.startDate)
    if (existing) {
      return { error: 'A plan already exists for that month.' }
    }

    const varStart =
      variableStartDate &&
      variableStartDate >= bounds.startDate &&
      variableStartDate <= bounds.endDate
        ? variableStartDate
        : bounds.startDate
    const varEnd =
      variableEndDate &&
      variableEndDate >= varStart &&
      variableEndDate <= bounds.endDate
        ? variableEndDate
        : bounds.endDate

    const carryover = await computePrevCarryoverForDate(plans, bounds.startDate)

    const { data: newPlan, error: insertError } = await supabase
      .from('monthly_plans')
      .insert({
        user_id: userId,
        cycle_start_date: bounds.startDate,
        cycle_end_date: bounds.endDate,
        variable_start_date: varStart,
        variable_end_date: varEnd,
        base_budget: round2(baseBudget),
        initial_emergency_reserve: round2(initialEmergencyReserve || 0),
        prev_pool_rollover: round2(carryover.poolRollover),
        prev_emergency_carry: round2(carryover.emergencyCarry),
        prev_advance_budget: round2(carryover.advanceBudget),
        funding_mode: 'installments',
      })
      .select()
      .single()

    if (insertError) return { error: insertError.message }

    const rollbackPlan = async () => {
      await supabase.from('monthly_plans').delete().eq('id', newPlan.id)
    }

    try {
      const validFixed = initialFixedList.filter(
        (item) => item.title?.trim() && Number(item.amount) > 0
      )

      let insertedFixed = []
      if (validFixed.length > 0) {
        const { data: fRows, error: fixedErr } = await supabase
          .from('fixed_expenses')
          .insert(
            validFixed.map((item) => ({
              plan_id: newPlan.id,
              user_id: userId,
              title: item.title.trim(),
              amount: round2(item.amount),
              due_date: item.dueDate || bounds.startDate,
              is_mid_month: false,
              is_paid: false,
            }))
          )
          .select()

        if (fixedErr) {
          await rollbackPlan()
          return { error: fixedErr.message }
        }
        insertedFixed = fRows || []
      }

      const createdInstallments = []

      // Auto-apply Advance Budget carried over from previous cycle
      if (carryover.advanceBudget > 0) {
        const advSplit = computeAutoInstallmentSplit({
          amount: carryover.advanceBudget,
          plan: newPlan,
          fixedExpenses: insertedFixed,
          existingInstallments: createdInstallments,
        })

        const { data: advRow, error: advErr } = await supabase
          .from('budget_installments')
          .insert({
            plan_id: newPlan.id,
            user_id: userId,
            amount: round2(carryover.advanceBudget),
            split_mode: 'auto',
            emergency_alloc: advSplit.emergencyAlloc,
            fixed_alloc: advSplit.fixedAlloc,
            variable_alloc: advSplit.variableAlloc,
            excess_advance: advSplit.excessAdvance,
            is_advance: true,
            received_date: bounds.startDate,
            note: 'Advance Budget Received from previous cycle',
          })
          .select()
          .single()

        if (advErr) {
          await rollbackPlan()
          return { error: advErr.message }
        }
        if (advRow) createdInstallments.push(advRow)
      }

      // Optional initial installment received on setup
      if (Number(initialReceivedAmount) > 0) {
        const amt = round2(initialReceivedAmount)
        const autoSplit = computeAutoInstallmentSplit({
          amount: amt,
          plan: newPlan,
          fixedExpenses: insertedFixed,
          existingInstallments: createdInstallments,
        })

        let alloc = autoSplit
        if (initialSplitMode === 'manual' && initialManualSplit) {
          alloc = {
            emergencyAlloc: round2(initialManualSplit.emergencyAlloc),
            fixedAlloc: round2(initialManualSplit.fixedAlloc),
            variableAlloc: round2(initialManualSplit.variableAlloc),
            excessAdvance: autoSplit.excessAdvance,
          }
        }

        const { error: instErr } = await supabase.from('budget_installments').insert({
          plan_id: newPlan.id,
          user_id: userId,
          amount: amt,
          split_mode: initialSplitMode === 'manual' ? 'manual' : 'auto',
          emergency_alloc: alloc.emergencyAlloc,
          fixed_alloc: alloc.fixedAlloc,
          variable_alloc: alloc.variableAlloc,
          excess_advance: alloc.excessAdvance,
          is_advance: false,
          received_date:
            todayYmd >= bounds.startDate && todayYmd <= bounds.endDate
              ? todayYmd
              : bounds.startDate,
          note: 'Initial budget received',
        })

        if (instErr) {
          await rollbackPlan()
          return { error: instErr.message }
        }
      }
    } catch (err) {
      await rollbackPlan()
      return { error: err?.message || 'Failed to finish creating monthly plan.' }
    }

    setSelectedCycleStart(bounds.startDate)
    await loadAll(bounds.startDate)
    return { success: true }
  }

  async function addInstallment({
    amount,
    splitMode = 'auto',
    manualSplit = null,
    receivedDate,
    note,
  }) {
    if (!selectedPlan) return { error: 'No active plan found.' }
    if (selectedPlan.is_closed || todayYmd > selectedPlan.cycle_end_date) {
      return { error: 'Cannot add installments after the cycle has ended.' }
    }

    const amt = round2(amount)
    if (amt <= 0) return { error: 'Enter an amount greater than 0.' }

    const autoSplit = computeAutoInstallmentSplit({
      amount: amt,
      plan: selectedPlan,
      fixedExpenses,
      existingInstallments: installments,
    })

    let emergencyAlloc = autoSplit.emergencyAlloc
    let fixedAlloc = autoSplit.fixedAlloc
    let variableAlloc = autoSplit.variableAlloc

    if (splitMode === 'manual' && manualSplit) {
      emergencyAlloc = round2(manualSplit.emergencyAlloc)
      fixedAlloc = round2(manualSplit.fixedAlloc)
      variableAlloc = round2(manualSplit.variableAlloc)
      const manualSum = round2(emergencyAlloc + fixedAlloc + variableAlloc)

      if (Math.abs(manualSum - autoSplit.usableAmount) > 0.05) {
        return {
          error: `Manual split must total ₹${autoSplit.usableAmount} (usable amount for this cycle).`,
        }
      }
    }

    const { error: err } = await supabase.from('budget_installments').insert({
      plan_id: selectedPlan.id,
      user_id: userId,
      amount: amt,
      split_mode: splitMode === 'manual' ? 'manual' : 'auto',
      emergency_alloc: emergencyAlloc,
      fixed_alloc: fixedAlloc,
      variable_alloc: variableAlloc,
      excess_advance: autoSplit.excessAdvance,
      is_advance: false,
      received_date: receivedDate || todayYmd,
      note: (note || '').trim(),
    })

    if (err) return { error: err.message }
    await loadAll(selectedPlan.cycle_start_date)
    return { success: true }
  }

  async function updateVariableDateRange({ variableStartDate, variableEndDate }) {
    if (!selectedPlan) return { error: 'No active plan found.' }
    if (
      variableStartDate < selectedPlan.cycle_start_date ||
      variableEndDate > selectedPlan.cycle_end_date ||
      variableStartDate > variableEndDate
    ) {
      return { error: 'Variable dates must stay inside the selected month.' }
    }

    const { error: err } = await supabase
      .from('monthly_plans')
      .update({
        variable_start_date: variableStartDate,
        variable_end_date: variableEndDate,
      })
      .eq('id', selectedPlan.id)

    if (err) return { error: err.message }
    await loadAll(selectedPlan.cycle_start_date)
    return { success: true }
  }

  // Extra top-up: increases current month's Variable budget
  async function addTopup({ totalAmount, note }) {
    if (!selectedPlan) return { error: 'No active plan found.' }
    const { error: err } = await supabase.from('budget_topups').insert({
      plan_id: selectedPlan.id,
      user_id: userId,
      total_amount: round2(totalAmount),
      note: (note || '').trim(),
    })
    if (err) return { error: err.message }
    await loadAll(selectedPlan.cycle_start_date)
    return { success: true }
  }

  async function addFixedExpense({ title, amount, dueDate }) {
    if (!selectedPlan) return { error: 'No active plan found.' }
    const { error: err } = await supabase.from('fixed_expenses').insert({
      plan_id: selectedPlan.id,
      user_id: userId,
      title: title.trim(),
      amount: round2(amount),
      due_date: dueDate || selectedPlan.cycle_start_date,
      is_mid_month: true,
      is_paid: false,
    })
    if (err) return { error: err.message }
    await loadAll(selectedPlan.cycle_start_date)
    return { success: true }
  }

  async function updateFixedExpense(fixedId, { title, amount, dueDate }) {
    const existing = fixedExpenses.find((f) => f.id === fixedId)
    if (existing?.is_paid && isFixedPaidLocked(existing.paid_at)) {
      return { error: 'This fixed expense is paid and locked after 24 hours.' }
    }

    const { error: err } = await supabase
      .from('fixed_expenses')
      .update({
        title: title.trim(),
        amount: round2(amount),
        due_date: dueDate,
      })
      .eq('id', fixedId)

    if (err) return { error: err.message }
    await loadAll(selectedCycleStart)
    return { success: true }
  }

  async function deleteFixedExpense(fixedId) {
    const existing = fixedExpenses.find((f) => f.id === fixedId)
    if (existing?.is_paid && isFixedPaidLocked(existing.paid_at)) {
      return { error: 'Cannot delete a paid fixed expense after 24 hours.' }
    }

    const { error: err } = await supabase.from('fixed_expenses').delete().eq('id', fixedId)
    if (err) return { error: err.message }
    await loadAll(selectedCycleStart)
    return { success: true }
  }

  const metrics = useMemo(() => {
    if (!selectedPlan) return null
    return calculatePlanMetrics({
      plan: selectedPlan,
      fixedExpenses,
      installments,
      topups,
      transfers,
      expenses,
      todayYmd,
      liveRollover: prevRollover.isLive ? prevRollover : null,
    })
  }, [
    selectedPlan,
    fixedExpenses,
    installments,
    topups,
    transfers,
    expenses,
    todayYmd,
    prevRollover,
  ])

  async function toggleFixedExpensePaid(fixedItem) {
    if (!selectedPlan || !metrics) return { error: 'No active plan found.' }

    if (fixedItem.is_paid) {
      if (isFixedPaidLocked(fixedItem.paid_at)) {
        return { error: 'Paid status is locked because more than 24 hours have passed.' }
      }
      const { error: err } = await supabase
        .from('fixed_expenses')
        .update({ is_paid: false, paid_at: null })
        .eq('id', fixedItem.id)
      if (err) return { error: err.message }
    } else {
      if (round2(metrics.fixedRemainingCash) < round2(fixedItem.amount)) {
        return {
          error: `Not enough cash in Fixed Expenses (available: ₹${metrics.fixedRemainingCash}, needed: ₹${fixedItem.amount}). Add an installment or transfer from Variable first.`,
        }
      }
      const { error: err } = await supabase
        .from('fixed_expenses')
        .update({ is_paid: true, paid_at: new Date().toISOString() })
        .eq('id', fixedItem.id)
      if (err) return { error: err.message }
    }

    await loadAll(selectedCycleStart)
    return { success: true }
  }

  async function transferBetweenBuckets({ fromBucket, toBucket, amount, note }) {
    if (!selectedPlan || !metrics) return { error: 'No active plan found.' }
    if (selectedPlan.is_closed) return { error: 'Cannot transfer money in a closed cycle.' }
    if (fromBucket === toBucket) return { error: 'Source and destination must be different.' }

    const amt = round2(amount)
    if (amt <= 0) return { error: 'Transfer amount must be greater than 0.' }

    const maxAvailable =
      fromBucket === 'variable'
        ? Math.max(0, round2(metrics.variableRemainingCash))
        : Math.max(0, round2(metrics.fixedRemainingCash))

    if (amt > maxAvailable) {
      return {
        error: `You only have ₹${maxAvailable} available to transfer from ${fromBucket}.`,
      }
    }

    const { error: err } = await supabase.from('bucket_transfers').insert({
      plan_id: selectedPlan.id,
      user_id: userId,
      from_bucket: fromBucket,
      to_bucket: toBucket,
      amount: amt,
      note: (note || '').trim(),
    })

    if (err) return { error: err.message }
    await loadAll(selectedCycleStart)
    return { success: true }
  }

  async function addExpense(payload) {
    if (!selectedPlan) return { error: 'No active plan found.' }
    const { error: err } = await supabase.from('expenses').insert({
      plan_id: selectedPlan.id,
      user_id: userId,
      expense_date: payload.expenseDate || todayYmd,
      amount: payload.isZeroSpend ? 0 : round2(payload.amount),
      category: payload.isZeroSpend ? 'Zero Spend' : payload.category,
      payment_mode: payload.paymentMode || 'UPI',
      expense_type: payload.isZeroSpend ? 'regular' : payload.expenseType || 'regular',
      is_zero_spend: Boolean(payload.isZeroSpend),
      note: (payload.note || '').trim(),
    })
    if (err) return { error: err.message }
    await loadAll(selectedPlan.cycle_start_date)
    return { success: true }
  }

  async function updateExpense(expenseId, updates) {
    const { error: err } = await supabase
      .from('expenses')
      .update({
        amount: round2(updates.amount),
        category: updates.category,
        payment_mode: updates.paymentMode,
        expense_type: updates.expenseType,
        note: (updates.note || '').trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', expenseId)
    if (err) return { error: err.message }
    await loadAll(selectedCycleStart)
    return { success: true }
  }

  async function deleteExpense(expenseId) {
    const { error: err } = await supabase.from('expenses').delete().eq('id', expenseId)
    if (err) return { error: err.message }
    await loadAll(selectedCycleStart)
    return { success: true }
  }

  return {
    todayYmd,
    activeCycle,
    plans,
    selectedCycleStart,
    selectedPlan,
    fixedExpenses,
    installments,
    topups,
    transfers,
    expenses,
    prevRollover,
    metrics,
    loading,
    error,
    selectCycle,
    refresh: () => loadAll(selectedCycleStart),
    computePrevCarryoverForDate,
    createMonthlyPlan,
    addInstallment,
    updateVariableDateRange,
    addTopup,
    addFixedExpense,
    updateFixedExpense,
    deleteFixedExpense,
    toggleFixedExpensePaid,
    transferBetweenBuckets,
    addExpense,
    updateExpense,
    deleteExpense,
  }
}