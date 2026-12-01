import { useState } from 'react'
import { AlertTriangle, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

export default function AdminDeleteUserModal({ user, onClose, onDeleted }) {
  const [confirmMobile, setConfirmMobile] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const expectedMobile = String(user?.mobile_number || '').trim()
  const isMatch = confirmMobile.trim() === expectedMobile

  async function handleConfirmDelete(e) {
    e.preventDefault()
    setError('')

    if (!isMatch) {
      setError('Mobile number does not match.')
      return
    }

    setBusy(true)

    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token

      if (sessionErr || !token) {
        setError('Admin session expired. Please log out and sign in again.')
        setBusy(false)
        return
      }

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-delete-user`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            targetUserId: user.id,
            confirmMobile: confirmMobile.trim(),
          }),
        }
      )

      const payload = await res.json().catch(() => ({}))

      if (!res.ok) {
        setError(payload.error || 'Failed to delete user.')
        setBusy(false)
        return
      }

      await onDeleted(user.id)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error while deleting user.')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Permanently Delete User</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {user.full_name} · {expectedMobile}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600">
          This permanently removes the user&apos;s login, profile, monthly plans, fixed expenses,
          top-ups, and daily expenses. This action cannot be undone.
        </p>

        {user.delete_requested && user.delete_reason && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs">
            <p className="font-medium text-amber-800 mb-0.5">User&apos;s deletion reason:</p>
            <p className="text-amber-900">{user.delete_reason}</p>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleConfirmDelete} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Type <span className="font-mono font-semibold text-slate-900">{expectedMobile}</span> to confirm
            </label>
            <input
              type="text"
              autoFocus
              required
              value={confirmMobile}
              onChange={(e) => setConfirmMobile(e.target.value)}
              placeholder="Enter user's mobile number"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !isMatch}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 text-white px-3.5 py-2 text-xs font-medium hover:bg-red-700 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{busy ? 'Deleting...' : 'Delete Permanently'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}