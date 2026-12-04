import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  FolderKanban,
  KeyRound,
  LogOut,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import AdminUserInspector from '../components/AdminUserInspector'
import AdminDeleteUserModal from '../components/AdminDeleteUserModal'

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

function StatusBadge({ status }) {
  const styles = {
    pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    rejected: 'bg-red-500/15 text-red-300 border-red-500/30',
    disabled: 'bg-slate-700/60 text-slate-300 border-slate-600',
  }

  return (
    <span
      className={`inline-block text-xs font-medium px-2.5 py-0.5 rounded-full border capitalize ${
        styles[status] || styles.disabled
      }`}
    >
      {status}
    </span>
  )
}

export default function AdminDashboard() {
  const { profile, logout } = useAuth()
  const [users, setUsers] = useState([])
  const [activeTab, setActiveTab] = useState('pending')
  const [selectedUserId, setSelectedUserId] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectBusy, setRejectBusy] = useState(false)
  const [rejectError, setRejectError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')

  // Admin Change Password modal state
  const [pwModalOpen, setPwModalOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')

  async function loadUsers() {
    setLoading(true)
    setError('')
    const { data, error: fetchError } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'user')
      .order('created_at', { ascending: false })

    if (fetchError) {
      setError(fetchError.message)
    } else {
      setUsers(data || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    loadUsers()
  }, [])

  function openPasswordModal() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPwError('')
    setPwSuccess('')
    setPwModalOpen(true)
  }

  async function handleAdminPasswordChange(e) {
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
    setPwSuccess('Admin password updated successfully.')
  }

  async function updateUserStatus(userId, newStatus) {
    setBusyId(userId)
    setError('')

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ status: newStatus })
      .eq('id', userId)

    if (updateError) {
      setError(updateError.message)
    } else {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, status: newStatus } : u))
      )
    }
    setBusyId(null)
  }

  async function confirmRejectPendingUser() {
    if (!rejectTarget) return
    setRejectBusy(true)
    setRejectError('')

    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token

      if (sessionErr || !token) {
        setRejectError('Admin session expired. Please log out and sign in again.')
        setRejectBusy(false)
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
            targetUserId: rejectTarget.id,
            confirmMobile: String(rejectTarget.mobile_number || '').trim(),
          }),
        }
      )

      const payload = await res.json().catch(() => ({}))

      if (!res.ok) {
        setRejectError(payload.error || 'Failed to reject and delete user.')
        setRejectBusy(false)
        return
      }

      setUsers((prev) => prev.filter((u) => u.id !== rejectTarget.id))
      setRejectBusy(false)
      setRejectTarget(null)
    } catch (err) {
      setRejectError(err instanceof Error ? err.message : 'Network error while rejecting user.')
      setRejectBusy(false)
    }
  }

  async function rejectDeletionRequest(userId) {
    setBusyId(userId)
    setError('')

    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        delete_requested: false,
        delete_requested_at: null,
        delete_reason: null,
      })
      .eq('id', userId)

    if (updateError) {
      setError(updateError.message)
    } else {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? {
                ...u,
                delete_requested: false,
                delete_requested_at: null,
                delete_reason: null,
              }
            : u
        )
      )
    }
    setBusyId(null)
  }

  function handleUserUpdated(updatedProfile) {
    setUsers((prev) =>
      prev.map((u) => (u.id === updatedProfile.id ? updatedProfile : u))
    )
  }

  function handleUserDeleted(deletedUserId) {
    setUsers((prev) => prev.filter((u) => u.id !== deletedUserId))
    if (selectedUserId === deletedUserId) {
      setSelectedUserId(null)
    }
  }

  const selectedUser = users.find((u) => u.id === selectedUserId) || null
  const pendingUsers = users.filter((u) => u.status === 'pending')
  const deleteRequests = users.filter((u) => u.delete_requested)
  const otherUsers = users.filter((u) => u.status !== 'pending')

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/80 sticky top-0 z-10 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-semibold leading-tight">Admin Portal</h1>
              <p className="text-xs text-slate-400">Signed in as {profile?.full_name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!selectedUser && (
              <button
                onClick={loadUsers}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}

            <button
              onClick={openPasswordModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-200 hover:bg-slate-800 cursor-pointer"
              title="Change Admin Password"
            >
              <KeyRound className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Password</span>
            </button>

            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs sm:text-sm text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6">
        {selectedUser ? (
          <AdminUserInspector
            user={selectedUser}
            onBack={() => setSelectedUserId(null)}
            onUserUpdated={handleUserUpdated}
          />
        ) : (
          <>
            {/* Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3 mb-6">
              <button
                onClick={() => setActiveTab('pending')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                  activeTab === 'pending'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>Pending Requests</span>
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                    activeTab === 'pending'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {pendingUsers.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('deletions')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                  activeTab === 'deletions'
                    ? 'bg-red-500 text-white'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Requests</span>
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                    activeTab === 'deletions'
                      ? 'bg-white/20 text-white'
                      : deleteRequests.length > 0
                        ? 'bg-red-500/20 text-red-300'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {deleteRequests.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('users')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                  activeTab === 'users'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>All Users</span>
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                    activeTab === 'users'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {otherUsers.length}
                </span>
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}

            {loading ? (
              <div className="text-center py-12 text-sm text-slate-400">Loading users...</div>
            ) : activeTab === 'pending' ? (
              pendingUsers.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
                  No pending registration requests right now.
                </div>
              ) : (
                <div className="space-y-4">
                  {pendingUsers.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="space-y-2 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-white">{u.full_name}</h2>
                          <StatusBadge status={u.status} />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-slate-300">
                          <p>
                            <span className="text-slate-500">Mobile:</span> {u.mobile_number}
                          </p>
                          <p>
                            <span className="text-slate-500">Status:</span> {u.employment_status}
                          </p>
                          <p>
                            <span className="text-slate-500">Doing now:</span>{' '}
                            {u.current_activity || '—'}
                          </p>
                          <p>
                            <span className="text-slate-500">Month starts:</span>{' '}
                            {ordinal(u.month_start_day)}
                          </p>
                        </div>

                        <div className="pt-1">
                          <p className="text-xs text-slate-500 mb-0.5">
                            Why they want to register:
                          </p>
                          <p className="text-slate-200 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
                            {u.registration_reason || '—'}
                          </p>
                        </div>
                      </div>

                      <div className="flex sm:flex-col gap-2 shrink-0">
                        <button
                          onClick={() => updateUserStatus(u.id, 'approved')}
                          disabled={busyId === u.id}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 text-slate-950 font-medium px-4 py-2 text-sm hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          Approve
                        </button>

                        <button
                          onClick={() => {
                            setRejectError('')
                            setRejectTarget(u)
                          }}
                          disabled={busyId === u.id}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 font-medium px-4 py-2 text-sm hover:bg-red-500/25 disabled:opacity-50 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : activeTab === 'deletions' ? (
              deleteRequests.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
                  No pending account deletion requests.
                </div>
              ) : (
                <div className="space-y-4">
                  {deleteRequests.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-xl border border-red-500/30 bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="space-y-2 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-white">{u.full_name}</h2>
                          <StatusBadge status={u.status} />
                          <span className="inline-block text-xs font-medium px-2.5 py-0.5 rounded-full border bg-red-500/15 text-red-300 border-red-500/30">
                            Deletion Requested
                          </span>
                        </div>

                        <p className="text-slate-400 text-xs">
                          Mobile: {u.mobile_number}
                          {u.delete_requested_at
                            ? ` · Requested on ${new Date(u.delete_requested_at).toLocaleString()}`
                            : ''}
                        </p>

                        <div className="pt-1">
                          <p className="text-xs text-slate-500 mb-0.5">Reason for deletion:</p>
                          <p className="text-slate-200 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
                            {u.delete_reason || '—'}
                          </p>
                        </div>
                      </div>

                      <div className="flex sm:flex-col gap-2 shrink-0">
                        <button
                          onClick={() => setDeleteTarget(u)}
                          disabled={busyId === u.id}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 text-white font-medium px-4 py-2 text-sm hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          Approve &amp; Delete
                        </button>

                        <button
                          onClick={() => rejectDeletionRequest(u.id)}
                          disabled={busyId === u.id}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-medium px-4 py-2 text-sm hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          Reject Request
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : otherUsers.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
                No processed users yet.
              </div>
            ) : (
              <div className="space-y-3">
                {otherUsers.map((u) => (
                  <div
                    key={u.id}
                    className="rounded-xl border border-slate-800 bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-white">{u.full_name}</h2>
                        <StatusBadge status={u.status} />
                        {u.delete_requested && (
                          <span className="inline-block text-xs font-medium px-2.5 py-0.5 rounded-full border bg-red-500/15 text-red-300 border-red-500/30">
                            Delete Requested
                          </span>
                        )}
                      </div>
                      <p className="text-slate-400">
                        {u.mobile_number} · {u.employment_status} ({u.current_activity || '—'}) ·
                        Cycle starts {ordinal(u.month_start_day)}
                      </p>
                      {!u.delete_requested && u.delete_cancel_reason && (
                        <p className="text-xs text-slate-400 pt-1">
                          <span className="text-slate-500">Last cancelled delete reason:</span>{' '}
                          {u.delete_cancel_reason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={() => setSelectedUserId(u.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold px-3.5 py-2 text-xs sm:text-sm hover:bg-amber-300 cursor-pointer"
                      >
                        <FolderKanban className="w-4 h-4" />
                        Manage Data
                      </button>

                      {u.status === 'approved' ? (
                        <button
                          onClick={() => updateUserStatus(u.id, 'disabled')}
                          disabled={busyId === u.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 px-3.5 py-2 text-xs sm:text-sm hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                        >
                          <UserX className="w-4 h-4" />
                          Disable
                        </button>
                      ) : (
                        <button
                          onClick={() => updateUserStatus(u.id, 'approved')}
                          disabled={busyId === u.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 px-3.5 py-2 text-xs sm:text-sm hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                          {u.status === 'rejected' ? 'Approve' : 'Re-enable'}
                        </button>
                      )}

                      <button
                        onClick={() => setDeleteTarget(u)}
                        disabled={busyId === u.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600/15 border border-red-500/30 text-red-300 px-3.5 py-2 text-xs sm:text-sm hover:bg-red-600 hover:text-white disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* Change Admin Password Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-400" />
                <h3 className="font-semibold text-white">Change Admin Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pwError && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                {pwError}
              </div>
            )}

            {pwSuccess && (
              <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{pwSuccess}</span>
              </div>
            )}

            <form onSubmit={handleAdminPasswordChange} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={pwBusy}
                  onClick={() => setPwModalOpen(false)}
                  className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="rounded-lg bg-amber-400 text-slate-950 px-4 py-2 text-xs font-semibold hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  {pwBusy ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject & Permanently Delete Pending Registration Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-white">Reject Registration Request?</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {rejectTarget.full_name} · {rejectTarget.mobile_number}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-300">
              Rejecting will permanently delete this user&apos;s registration details and login from
              the database. They will not appear in All Users.
            </p>

            {rejectError && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                {rejectError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={rejectBusy}
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejectBusy}
                onClick={confirmRejectPendingUser}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 text-white px-3.5 py-2 text-xs font-medium hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>{rejectBusy ? 'Rejecting...' : 'Reject & Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <AdminDeleteUserModal
          user={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={handleUserDeleted}
        />
      )}
    </div>
  )
}