'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, Eye, Pencil } from 'lucide-react';
import ViewModal from '../../../components/ViewModal';

type Role = {
  role_id: number;
  role_name: string;
};

type UserRow = {
  user_id: number;
  full_name: string;
  login_id: string;
  email_id: string | null;
  mobile_no: string | null;
  role_id: number;
  role_name: string;
  is_active: boolean;
};

type UserForm = {
  full_name: string;
  email_id: string;
  mobile_no: string;
  role_id: string;
};

const EMPTY_FORM: UserForm = {
  full_name: '',
  email_id: '',
  mobile_no: '',
  role_id: '',
};

export default function UserAccessPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showFormModal, setShowFormModal] = useState(false);
  const [viewingUser, setViewingUser] = useState<UserRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    const token = sessionStorage.getItem('admin_token');

    const response = await fetch('/api/user-access', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Unable to load users');
    }

    setRoles(data.roles || []);
    setUsers(data.users || []);
  }, []);

  useEffect(() => {
    loadData()
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unable to load users');
      })
      .finally(() => setPageLoading(false));
  }, [loadData]);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();

    return users.filter((user) => {
      const matchesSearch =
        !query ||
        [
          user.full_name,
          user.email_id,
          user.login_id,
          user.mobile_no,
          user.role_name,
        ].some((value) =>
          String(value || '').toLowerCase().includes(query)
        );

      const matchesRole =
        roleFilter === 'all' ||
        String(user.role_id) === roleFilter;

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && user.is_active) ||
        (statusFilter === 'inactive' && !user.is_active);

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  const counts = useMemo(
    () => ({
      total: users.length,
      active: users.filter((user) => user.is_active).length,
      inactive: users.filter((user) => !user.is_active).length,
    }),
    [users]
  );

  const openAddModal = () => {
    setEditingUser(null);
    setForm({
      ...EMPTY_FORM,
      role_id: roles[0] ? String(roles[0].role_id) : '',
    });
    setError('');
    setMessage('');
    setShowFormModal(true);
  };

  const openEditModal = (user: UserRow) => {
    setEditingUser(user);

    setForm({
      full_name: user.full_name || '',
      email_id: user.email_id || user.login_id || '',
      mobile_no: user.mobile_no || '',
      role_id: String(user.role_id),
    });

    setError('');
    setMessage('');
    setShowFormModal(true);
  };

  const handleSaveUser = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setLoading(true);
    setError('');
    setMessage('');

    try {
      const token = sessionStorage.getItem('admin_token');
      const isEditing = Boolean(editingUser);

      const response = await fetch('/api/user-access', {
        method: isEditing ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          isEditing
            ? {
                action: 'update_details',
                user_id: editingUser?.user_id,
                ...form,
              }
            : form
        ),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to save user');
      }

      setShowFormModal(false);
      setEditingUser(null);
      setForm(EMPTY_FORM);

      setMessage(
        data.message ||
          (isEditing
            ? 'User updated successfully.'
            : 'User created successfully.')
      );

      await loadData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to save user'
      );
    } finally {
      setLoading(false);
    }
  };

  // Active / Inactive toggle
  const handleToggleStatus = async (user: UserRow) => {
    if (loading) return;

    const nextStatus = !user.is_active;

    setLoading(true);
    setError('');
    setMessage('');

    // Immediately update the UI.
    setUsers((previous) =>
      previous.map((item) =>
        item.user_id === user.user_id
          ? { ...item, is_active: nextStatus }
          : item
      )
    );

    try {
      const token = sessionStorage.getItem('admin_token');

      const response = await fetch('/api/user-access', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'update_status',
          user_id: user.user_id,
          is_active: nextStatus,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to update status');
      }

      setMessage(
        data.message || 'User status updated successfully.'
      );

      await loadData();
    } catch (err: unknown) {
      // Revert UI if API fails.
      setUsers((previous) =>
        previous.map((item) =>
          item.user_id === user.user_id
            ? { ...item, is_active: user.is_active }
            : item
        )
      );

      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update status'
      );
    } finally {
      setLoading(false);
    }
  };

  const buildViewSections = (user: UserRow) => [
    {
      title: 'User Information',
      fields: [
        { label: 'Full Name', value: user.full_name },
        { label: 'Login ID', value: user.login_id },
        { label: 'Email', value: user.email_id || '-' },
        { label: 'Mobile Number', value: user.mobile_no || '-' },
        { label: 'Role', value: user.role_name },
        {
          label: 'Account Status',
          value: user.is_active ? 'Active' : 'Inactive',
        },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Heading */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="mb-2 flex items-center gap-2 text-2xl font-bold text-white sm:text-3xl">
            <Users className="h-6 w-6 flex-shrink-0 text-blue-400 sm:h-8 sm:w-8" />
            <span>Admin / Headmaster Users</span>
          </h1>

          <p className="text-sm text-white/60 sm:text-base">
            Manage Admin and Headmaster users and their account status.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 font-semibold text-white transition hover:opacity-90"
        >
          + Add User
        </button>
      </div>

      {/* Dashboard Cards */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:mb-8 sm:grid-cols-2 sm:gap-6 md:grid-cols-3">
        <div className="rounded-2xl bg-gradient-to-r from-blue-500 to-cyan-500 p-4 sm:p-6">
          <p className="text-sm text-white/80">Total Users</p>
          <p className="text-3xl font-bold text-white sm:text-4xl">
            {counts.total}
          </p>
          <p className="mt-2 text-xs text-white/60 sm:text-sm">
            All Admin and Headmaster accounts
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-r from-green-500 to-emerald-500 p-4 sm:p-6">
          <p className="text-sm text-white/80">Active Users</p>
          <p className="text-3xl font-bold text-white sm:text-4xl">
            {counts.active}
          </p>
          <p className="mt-2 text-xs text-white/60 sm:text-sm">
            Currently active accounts
          </p>
        </div>

        <div className="rounded-2xl bg-gradient-to-r from-orange-500 to-red-500 p-4 sm:col-span-2 sm:p-6 md:col-span-1">
          <p className="text-sm text-white/80">Inactive Users</p>
          <p className="text-3xl font-bold text-white sm:text-4xl">
            {counts.inactive}
          </p>
          <p className="mt-2 text-xs text-white/60 sm:text-sm">
            Currently inactive accounts
          </p>
        </div>
      </div>

      {error && !showFormModal && (
        <p className="rounded-lg border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

     

      {/* Search, Filters and Users Table */}
      <section className="rounded-2xl border border-white/10 bg-white/10 p-4 sm:p-5">
        <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-[minmax(220px,1fr)_200px_180px]">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email, mobile or role..."
            className="w-full rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-sm text-white outline-none placeholder:text-white/40 focus:border-cyan-400"
          />

          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            className="rounded-lg border border-white/20 bg-slate-800 px-4 py-3 text-sm text-white outline-none focus:border-cyan-400"
            aria-label="Filter by role"
          >
            <option value="all">All Roles</option>

            {roles.map((role) => (
              <option
                key={role.role_id}
                value={String(role.role_id)}
              >
                {role.role_name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-lg border border-white/20 bg-slate-800 px-4 py-3 text-sm text-white outline-none focus:border-cyan-400"
            aria-label="Filter by account status"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div className="mb-3 flex items-center justify-between text-sm text-white/60">
          <span>
            Showing {filteredUsers.length} of {users.length} users
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm text-white">
            <thead className="bg-white/10 text-white/80">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>

            <tbody>
              {pageLoading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-white/60"
                  >
                    Loading users...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-white/50"
                  >
                    No users found for the selected filters.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr
                    key={user.user_id}
                    className="border-t border-white/10 transition hover:bg-white/5"
                  >
                    <td className="px-4 py-3 font-medium">
                      {user.full_name}
                    </td>

                    <td className="px-4 py-3">
                      {user.email_id || user.login_id || '—'}
                    </td>

                    <td className="px-4 py-3">
                      {user.mobile_no || '—'}
                    </td>

                    <td className="px-4 py-3">
                      {user.role_name}
                    </td>

                    {/* Clickable Active / Inactive */}
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(user)}
                        disabled={loading}
                        className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                          user.is_active
                            ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                            : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                        }`}
                        title={`Click to ${
                          user.is_active ? 'deactivate' : 'activate'
                        } this user`}
                      >
                        {user.is_active ? '● Active' : '○ Inactive'}
                      </button>
                    </td>

                    {/* View and Edit Icons */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingUser(user)}
                          className="rounded-lg bg-gray-500/20 p-2 text-gray-300 transition hover:bg-gray-500/30"
                          title="View Details"
                          aria-label={`View ${user.full_name}`}
                        >
                          <Eye size={16} />
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(user)}
                          disabled={loading}
                          className="rounded-lg bg-blue-500/20 p-2 text-blue-400 transition hover:bg-blue-500/30 disabled:opacity-50"
                          title="Edit"
                          aria-label={`Edit ${user.full_name}`}
                        >
                          <Pencil size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit User Popup */}
      {showFormModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !loading
            ) {
              setShowFormModal(false);
              setEditingUser(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-form-title"
            className="w-full max-w-xl rounded-2xl border border-white/15 bg-slate-900 p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2
                  id="user-form-title"
                  className="text-xl font-bold text-white"
                >
                  {editingUser
                    ? 'Edit Admin / Headmaster'
                    : 'Add Admin / Headmaster'}
                </h2>

                <p className="mt-1 text-sm text-white/55">
                  {editingUser
                    ? 'Update the user details below.'
                    : 'Enter the user details below.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowFormModal(false);
                  setEditingUser(null);
                }}
                disabled={loading}
                aria-label="Close"
                className="rounded-lg px-2 py-1 text-xl text-white/60 hover:bg-white/10"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm text-white/80">
                  Full Name *
                </label>

                <input
                  required
                  value={form.full_name}
                onChange={(event) => {
  const nameOnly = event.target.value.replace(/[^\p{L}\s.'-]/gu, '');

  setForm({
    ...form,
    full_name: nameOnly,
  });
}}
                  placeholder="Enter full name"
                  className="w-full rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-white/35 focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm text-white/80">
                  Email *
                </label>

                <input
                  required
                  type="email"
                  value={form.email_id}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      email_id: event.target.value,
                    })
                  }
                  placeholder="Enter email address"
                  className="w-full rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-white/35 focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm text-white/80">
                  Mobile Number
                </label>
<input
  type="tel"
  inputMode="numeric"
  maxLength={10}
  value={form.mobile_no}
  onChange={(event) => {
    const numbersOnly = event.target.value
      .replace(/\D/g, '')
      .slice(0, 10);

    setForm({
      ...form,
      mobile_no: numbersOnly,
    });
  }}
  placeholder="Enter 10-digit mobile number"
  className="w-full rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-white/35 focus:border-cyan-400"
/>
              </div>

              <div>
                <label className="mb-1.5 block text-sm text-white/80">
                  Role *
                </label>

                <select
                  required
                  value={form.role_id}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      role_id: event.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-white/20 bg-slate-800 px-4 py-3 text-white outline-none focus:border-cyan-400"
                >
                  <option value="">Select Role</option>

                  {roles.map((role) => (
                    <option
                      key={role.role_id}
                      value={String(role.role_id)}
                    >
                      {role.role_name}
                    </option>
                  ))}
                </select>
              </div>

             

              {error && (
                <p className="text-sm text-red-300">{error}</p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowFormModal(false);
                    setEditingUser(null);
                  }}
                  disabled={loading}
                  className="rounded-lg border border-white/20 px-5 py-2.5 text-white/80 hover:bg-white/5"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={loading || roles.length === 0}
                  className="rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 font-semibold text-white disabled:opacity-50"
                >
                  {loading
                    ? 'Saving...'
                    : editingUser
                    ? 'Save Changes'
                    : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View User Details */}
      <ViewModal
        isOpen={!!viewingUser}
        title={
          viewingUser
            ? `${viewingUser.full_name} — ${viewingUser.role_name}`
            : ''
        }
        sections={
          viewingUser ? buildViewSections(viewingUser) : []
        }
        onClose={() => setViewingUser(null)}
      />
    </div>
  );
}