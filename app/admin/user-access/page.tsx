
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Eye,
  Pencil,
  Plus,
  Search,
  X,
  UserCheck,
  UserX,
  RefreshCw,
} from 'lucide-react';
import ViewModal from '../../../components/ViewModal';

type Role = {
  role_id: number;
  role_name: string;
};

type UserRow = {
  user_id: number;
  full_name: string;
  username: string | null;
  login_id: string;
  email_id: string | null;
  mobile_no: string | null;
  role_id: number;
  role_name: string;
  is_active: boolean;
};

type UserForm = {
  full_name: string;
  username: string;
  email_id: string;
  mobile_no: string;
  role_id: string;
};

const API_URL = '/admin/api/user-access';

const EMPTY_FORM: UserForm = {
  full_name: '',
  username: '',
  email_id: '',
  mobile_no: '',
  role_id: '',
};

export default function UserAccessPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);

  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [viewingUser, setViewingUser] = useState<UserRow | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');

  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    const response = await fetch(API_URL, {
      method: 'GET',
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
      .catch((err) =>
        setError(err.message || 'Unable to load users')
      )
      .finally(() => setPageLoading(false));
  }, [loadData]);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();

    return users.filter((user) => {
      const matchesSearch = [
        user.full_name,
        user.username,
        user.login_id,
        user.email_id,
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

  const counts = {
    total: users.length,
    active: users.filter((user) => user.is_active).length,
    inactive: users.filter((user) => !user.is_active).length,
  };

  const openAdd = () => {
    setEditingUser(null);

    setForm({
      ...EMPTY_FORM,
      role_id: roles[0] ? String(roles[0].role_id) : '',
    });

    setError('');
    setMessage('');
    setShowForm(true);
  };

  const openEdit = (user: UserRow) => {
    setEditingUser(user);

    setForm({
      full_name: user.full_name || '',
      username: user.username || '',
      email_id: user.email_id || user.login_id || '',
      mobile_no: user.mobile_no || '',
      role_id: String(user.role_id),
    });

    setError('');
    setMessage('');
    setShowForm(true);
  };

  const handleSave = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setError('');
    setMessage('');

    const fullName = form.full_name.trim();
    const email = form.email_id.trim();
    const mobile = form.mobile_no.trim();

    if (!/^[A-Za-z ]+$/.test(fullName)) {
      setError('Name should contain alphabets and spaces only.');
      return;
    }

    if (!/^[A-Za-z0-9._%+-]+@gmail\.com$/i.test(email)) {
      setError('Please enter a valid Gmail address ending with @gmail.com.');
      return;
    }

    if (!/^[0-9]{10}$/.test(mobile)) {
      setError('Mobile number must contain exactly 10 digits.');
      return;
    }

    if (!form.role_id) {
      setError('Please select a role.');
      return;
    }

    setLoading(true);

    try {
      const isEditing = Boolean(editingUser);

      const payload = {
        ...form,
        full_name: fullName,
        email_id: email,
        mobile_no: mobile,
        username: form.username.trim() || '',
      };

      const response = await fetch(API_URL, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          isEditing
            ? {
                action: 'update_details',
                user_id: editingUser?.user_id,
                ...payload,
              }
            : payload
        ),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to save user');
      }

      setShowForm(false);
      setEditingUser(null);
      setForm(EMPTY_FORM);

      setMessage(data.message || 'User saved successfully.');

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save user'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (user: UserRow) => {
    if (loading) return;

    setLoading(true);
    setError('');
    setMessage('');

    try {
      const response = await fetch(API_URL, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'update_status',
          user_id: user.user_id,
          is_active: !user.is_active,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to update status');
      }

      setMessage(data.message || 'Status updated successfully.');

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update status'
      );
    } finally {
      setLoading(false);
    }
  };

  const viewSections = viewingUser
    ? [
        {
          title: 'User Information',
          fields: [
            { label: 'User ID', value: viewingUser.user_id },
            { label: 'Full Name', value: viewingUser.full_name },
            { label: 'Username', value: viewingUser.username || '-' },
            { label: 'Login ID', value: viewingUser.login_id },
            { label: 'Email', value: viewingUser.email_id || '-' },
            { label: 'Mobile Number', value: viewingUser.mobile_no || '-' },
            { label: 'Role', value: viewingUser.role_name },
            {
              label: 'Account Status',
              value: viewingUser.is_active ? 'Active' : 'Inactive',
            },
          ],
        },
      ]
    : [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-6">

        {/* Header */}
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="flex items-center gap-3 text-2xl font-bold text-white sm:text-3xl">
              <Users className="h-7 w-7 text-blue-400" />
              Admin / Headmaster Users
            </h1>

            <p className="mt-2 text-sm text-white/60">
              Manage Admin and Headmaster accounts.
            </p>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 px-5 py-3 font-semibold text-white shadow-lg transition hover:shadow-green-500/20 sm:w-auto"
          >
            <Plus size={18} />
            Add User
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          <div className="rounded-2xl bg-gradient-to-r from-blue-500 to-cyan-500 p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-white/80">Total Users</p>
                <p className="mt-2 text-3xl font-bold text-white">
                  {counts.total}
                </p>
                <p className="mt-1 text-xs text-white/70">
                  All Admin and HM accounts
                </p>
              </div>
              <Users className="h-10 w-10 text-white/70" />
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-r from-green-500 to-emerald-500 p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-white/80">Active Users</p>
                <p className="mt-2 text-3xl font-bold text-white">
                  {counts.active}
                </p>
                <p className="mt-1 text-xs text-white/70">
                  Currently active accounts
                </p>
              </div>
              <UserCheck className="h-10 w-10 text-white/70" />
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-r from-orange-500 to-red-500 p-5 shadow-lg">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-white/80">Inactive Users</p>
                <p className="mt-2 text-3xl font-bold text-white">
                  {counts.inactive}
                </p>
                <p className="mt-1 text-xs text-white/70">
                  Currently inactive accounts
                </p>
              </div>
              <UserX className="h-10 w-10 text-white/70" />
            </div>
          </div>
        </div>

        {/* Alerts */}
        {error && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-300">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')}>
              <X size={18} />
            </button>
          </div>
        )}

        {message && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-green-400/30 bg-green-500/10 p-4 text-sm text-green-300">
            <span>{message}</span>
            <button type="button" onClick={() => setMessage('')}>
              <X size={18} />
            </button>
          </div>
        )}

        {/* Search and Filters */}
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-white/40" />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, username, email or ID..."
              className="w-full rounded-xl border border-white/10 bg-slate-900/60 py-3 pl-10 pr-4 text-sm text-white outline-none placeholder:text-white/40 focus:border-blue-400"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none sm:w-auto"
          >
            <option value="all">All Roles</option>
            {roles.map((role) => (
              <option key={role.role_id} value={role.role_id}>
                {role.role_name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none sm:w-auto"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        {/* Users Table */}
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-6">
            <div>
              <h2 className="font-semibold text-white">User List</h2>
              <p className="mt-1 text-xs text-white/50">
                {filteredUsers.length} users found
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setPageLoading(true);
                loadData()
                  .catch((err) => setError(err.message))
                  .finally(() => setPageLoading(false));
              }}
              disabled={pageLoading}
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70 transition hover:bg-white/10 disabled:opacity-50"
            >
              <RefreshCw size={15} className={pageLoading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-white/10">
                <tr>
                  {[
                    'User ID',
                    'Name',
                    'Username',
                    'Email',
                    'Role',
                    'Status',
                    'Actions',
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="px-4 py-4 text-xs font-semibold text-white/80"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-white/5">
                {pageLoading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-white/60">
                      Loading users...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-white/60">
                      No users found
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => (
                    <tr
                      key={user.user_id}
                      className="transition hover:bg-white/5"
                    >
                      <td className="px-4 py-4 text-sm text-white/60">
                        {user.user_id}
                      </td>

                      <td className="px-4 py-4 text-sm font-medium text-white">
                        {user.full_name}
                      </td>

                      <td className="px-4 py-4 text-sm text-white/70">
                        {user.username || '-'}
                      </td>

                      <td className="px-4 py-4 text-sm text-white/70">
                        {user.email_id || '-'}
                      </td>

                      <td className="px-4 py-4 text-sm text-white/70">
                        {user.role_name}
                      </td>

                      <td className="px-4 py-4">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleToggleStatus(user)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                            user.is_active
                              ? 'bg-green-500/20 text-green-300 hover:bg-green-500/30'
                              : 'bg-red-500/20 text-red-300 hover:bg-red-500/30'
                          }`}
                        >
                          {user.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setViewingUser(user)}
                            title="View"
                            className="rounded-lg bg-blue-500/20 p-2 text-blue-300 transition hover:bg-blue-500/30"
                          >
                            <Eye size={16} />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEdit(user)}
                            title="Edit"
                            className="rounded-lg bg-amber-500/20 p-2 text-amber-300 transition hover:bg-amber-500/30"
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
        </div>

        {/* Add / Edit Modal */}
        {showForm && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-4">
            <form
              onSubmit={handleSave}
              className="my-auto w-full max-w-xl space-y-5 rounded-2xl border border-white/10 bg-gradient-to-br from-slate-800 to-slate-900 p-5 shadow-2xl sm:p-7"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-white">
                    {editingUser ? 'Edit User' : 'Add Admin / Headmaster'}
                  </h2>
                  <p className="mt-1 text-xs text-white/50">
                    Enter the account information below.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingUser(null);
                    setError('');
                  }}
                  className="rounded-lg p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  label="Full Name"
                  value={form.full_name}
                  required
                  placeholder="Enter full name"
                  onChange={(value) =>
                    setForm({
                      ...form,
                      full_name: value.replace(/[^A-Za-z ]/g, ''),
                    })
                  }
                />

                <FormField
                  label="Username"
                  value={form.username}
                  disabled
                  placeholder="Disabled"
                  onChange={(value) =>
                    setForm({ ...form, username: value })
                  }
                />

                <FormField
                  label="Email"
                  type="email"
                  value={form.email_id}
                  required
                  placeholder="example@gmail.com"
                  onChange={(value) =>
                    setForm({ ...form, email_id: value })
                  }
                />

                <FormField
                  label="Mobile Number"
                  value={form.mobile_no}
                  required
                  placeholder="10 digit mobile number"
                  maxLength={10}
                  onChange={(value) =>
                    setForm({
                      ...form,
                      mobile_no: value.replace(/\D/g, '').slice(0, 10),
                    })
                  }
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-white/80">
                  Role <span className="text-red-400">*</span>
                </label>

                <select
                  required
                  value={form.role_id}
                  onChange={(e) =>
                    setForm({ ...form, role_id: e.target.value })
                  }
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-blue-400"
                >
                  <option value="">Select Role</option>

                  {roles.map((role) => (
                    <option key={role.role_id} value={role.role_id}>
                      {role.role_name}
                    </option>
                  ))}
                </select>
              </div>

              {error && (
                <p className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">
                  {error}
                </p>
              )}

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingUser(null);
                    setError('');
                  }}
                  className="flex-1 rounded-xl border border-white/10 bg-white/5 py-3 font-semibold text-white/80 transition hover:bg-white/10"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 py-3 font-semibold text-white transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading
                    ? 'Saving...'
                    : editingUser
                      ? 'Update User'
                      : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* View Details */}
        <ViewModal
          isOpen={Boolean(viewingUser)}
          title="Admin / Headmaster Details"
          sections={viewSections}
          onClose={() => setViewingUser(null)}
        />
      </div>
    </div>
  );
}

function FormField({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  placeholder = '',
  maxLength,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-medium text-white/80">
        {label}
        {required && <span className="ml-1 text-red-400">*</span>}
      </label>

      <input
        type={type}
        required={required}
        disabled={disabled}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-blue-400 ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
      />
    </div>
  );
}
