import { useState } from 'react'
import { AlertTriangle, LogOut, RotateCcw } from 'lucide-react'
import { supabase } from '../lib/supabase'

export default function PendingDeletionScreen({ profile, onCancelled, onLogout }) {
  const [cancelReason, setCancelReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleCancelRequest(e) {
    e.preventDefault()
    setError('')

    if (!cancelReason.trim()) {
      setError('Please write why you want to cancel the deletion request.')
      return
    }

    setBusy(true)
    const { error: rpcErr } = await supabase.rpc('cancel_account_deletion', {
      p_cancel_reason: cancelReason.trim(),
    })
    setBusy(false)

    if (rpcErr) {
      setError(rpcErr.message)
      return
    }

    await onCancelled()
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Account Deletion Requested
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {profile.full_name} · {profile.mobile_number}
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600">
          Your account is currently locked while waiting for Admin to approve permanent deletion.
          You cannot access your dashboard until you cancel this request.
        </p>

        {profile.delete_reason && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
            <p className="text-slate-500 mb-0.5">Your deletion reason:</p>
            <p className="text-slate-800">{profile.delete_reason}</p>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleCancelRequest} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Why do you want to cancel the deletion?
            </label>
            <textarea
              rows={3}
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Explain why you want to keep your account..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{busy ? 'Cancelling Request...' : 'Cancel Delete Request'}</span>
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  )
}