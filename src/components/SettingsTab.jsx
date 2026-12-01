import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { AlertTriangle, CheckCircle2, KeyRound, Trash2, User } from 'lucide-react'
import { supabase } from '../lib/supabase'

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

export default function SettingsTab({ profile, onDeletionRequested }) {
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

    // Verify current password without disturbing the active browser session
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
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Settings</h2>
        <p className="text-sm text-slate-500">
          Manage your password and account preferences.
        </p>
      </div>

      {/* Account Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
          <User className="w-4 h-4 text-slate-500" />
          <span>Profile Details</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Name</p>
            <p className="font-medium text-slate-900 mt-0.5">{profile.full_name}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Mobile ID</p>
            <p className="font-medium text-slate-900 mt-0.5">{profile.mobile_number}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-xs text-slate-500">Month Starts</p>
            <p className="font-medium text-slate-900 mt-0.5">
              {ordinal(profile.month_start_day)} of every month
            </p>
          </div>
        </div>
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