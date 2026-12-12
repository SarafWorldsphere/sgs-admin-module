
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, Eye, Pencil, Plus, Search, X } from 'lucide-react';
import ViewModal from '../../../components/ViewModal';

type Role = {
  role_id: number;
  role_name: string;
};

type UserRow = {
  user_id: number;
  full_name: string;
  username: string;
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
    const response = await fetch('/api/user-access', {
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
      .catch((err) => setError(err.message || 'Unable to load users'))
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
        roleFilter === 'all' || String(user.role_id) === roleFilter;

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

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    try {
      const isEditing = Boolean(editingUser);

      const response = await fetch('/api/user-access', {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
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

      setShowForm(false);
      setEditingUser(null);
      setForm(EMPTY_FORM);
      setMessage(data.message || 'User saved successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save user');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (user: UserRow) => {
    if (loading) return;

    const nextStatus = !user.is_active;
    setLoading(true);
    setError('');
    setMessage('');

    try {
      const response = await fetch('/api/user-access', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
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

      setMessage(data.message || 'Status updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status');
    } finally {
      setLoading(false);
    }
  };

  const viewSections = viewingUser
    ? [{
        title: 'User Information',
        fields: [
          { label: 'Full Name', value: viewingUser.full_name },
          { label: 'Username', value: viewingUser.username },
          { label: 'Login ID', value: viewingUser.login_id },
          { label: 'Email', value: viewingUser.email_id },
          { label: 'Mobile Number', value: viewingUser.mobile_no },
          { label: 'Role', value: viewingUser.role_name },
          {
            label: 'Account Status',
            value: viewingUser.is_active ? 'Active' : 'Inactive',
          },
        ],
      }]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white sm:text-3xl">
            <Users className="h-7 w-7 text-blue-400" />
            Admin / Headmaster Users
          </h1>
          <p className="mt-2 text-sm text-white/60">
            Manage Admin and Headmaster accounts.
          </p>
        </div>

        <button
          onClick={openAdd}
          className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 font-semibold text-white"
        >
          <Plus size={18} /> Add User
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard title="Total Users" value={counts.total} />
        <StatCard title="Active Users" value={counts.active} />
        <StatCard title="Inactive Users" value={counts.inactive} />
      </div>

      {error && (
        <p className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {message && (
        <p className="rounded-lg border border-green-400/30 bg-green-500/10 p-3 text-sm text-green-300">
          {message}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3">
          <Search size={18} className="text-white/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users..."
            className="w-full bg-transparent py-3 text-sm text-white outline-none"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-white/10 bg-slate-800 px-4 py-3 text-sm text-white"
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
          className="rounded-lg border border-white/10 bg-slate-800 px-4 py-3 text-sm text-white"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/5">
        <table className="w-full min-w-[760px] text-left">
          <thead className="bg-white/10">
            <tr>
              {['User ID', 'Name', 'Username', 'Email', 'Role', 'Status', 'Actions'].map((heading) => (
                <th key={heading} className="px-4 py-4 text-xs font-semibold text-white/80">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageLoading ? (
              <tr><td colSpan={7} className="py-8 text-center text-white/60">Loading users...</td></tr>
            ) : filteredUsers.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-white/60">No users found</td></tr>
            ) : filteredUsers.map((user) => (
              <tr key={user.user_id} className="border-t border-white/10">
                <td className="px-4 py-4 text-sm text-white/70">{user.user_id}</td>
                <td className="px-4 py-4 text-sm font-medium text-white">{user.full_name}</td>
                <td className="px-4 py-4 text-sm text-white/70">{user.username}</td>
                <td className="px-4 py-4 text-sm text-white/70">{user.email_id || '-'}</td>
                <td className="px-4 py-4 text-sm text-white/70">{user.role_name}</td>
                <td className="px-4 py-4">
                  <button
                    disabled={loading}
                    onClick={() => handleToggleStatus(user)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      user.is_active
                        ? 'bg-green-500/20 text-green-300'
                        : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    {user.is_active ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-4 py-4">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setViewingUser(user)}
                      title="View"
                      className="rounded-lg bg-blue-500/20 p-2 text-blue-300"
                    >
                      <Eye size={16} />
                    </button>
                    <button
                      onClick={() => openEdit(user)}
                      title="Edit"
                      className="rounded-lg bg-amber-500/20 p-2 text-amber-300"
                    >
                      <Pencil size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl space-y-4 rounded-2xl border border-white/10 bg-slate-900 p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">
                {editingUser ? 'Edit User' : 'Add Admin / Headmaster'}
              </h2>
              <button type="button" onClick={() => setShowForm(false)} className="text-white/60">
                <X />
              </button>
            </div>

            <FormField label="Full Name" value={form.full_name} onChange={(value) => setForm({ ...form, full_name: value })} />
            <FormField label="Username" value={form.username} onChange={(value) => setForm({ ...form, username: value })} />
            <FormField label="Email" type="email" value={form.email_id} onChange={(value) => setForm({ ...form, email_id: value })} />
            <FormField label="Mobile Number" value={form.mobile_no} onChange={(value) => setForm({ ...form, mobile_no: value })} />

            <div>
              <label className="mb-1 block text-sm text-white/70">Role</label>
              <select
                required
                value={form.role_id}
                onChange={(e) => setForm({ ...form, role_id: e.target.value })}
                className="w-full rounded-lg border border-white/10 bg-slate-800 px-3 py-3 text-white"
              >
                <option value="">Select Role</option>
                {roles.map((role) => (
                  <option key={role.role_id} value={role.role_id}>
                    {role.role_name}
                  </option>
                ))}
              </select>
            </div>

            {error && <p className="text-sm text-red-300">{error}</p>}

            <button
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 py-3 font-semibold text-white disabled:opacity-50"
            >
              {loading ? 'Saving...' : editingUser ? 'Update User' : 'Create User'}
            </button>
          </form>
        </div>
      )}

      <ViewModal
        isOpen={Boolean(viewingUser)}
        title="Admin / Headmaster Details"
        sections={viewSections}
        onClose={() => setViewingUser(null)}
      />
    </div>
  );
}

function StatCard({ title, value }: { title: string; value: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <p className="text-sm text-white/60">{title}</p>
      <p className="mt-2 text-3xl font-bold text-white">{value}</p>
    </div>
  );
}

function FormField({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-sm text-white/70">{label}</label>
      <input
        type={type}
       required={
  label === 'Full Name' ||
  label === 'Username' ||
  label === 'Email'
}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/10 bg-slate-800 px-3 py-3 text-white outline-none"
      />
    </div>
  );
}
