'use client';

import { useEffect, useState } from 'react';

type Role = {
  role_id: number;
  role_name: string;
};

export default function UserAccessPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [form, setForm] = useState({
    full_name: '',
    email_id: '',
    mobile_no: '',
    role_id: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const loadRoles = async () => {
      try {
        const token = sessionStorage.getItem('admin_token');

        const response = await fetch('/api/user-access', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Unable to load roles');
        }

        setRoles(data.roles || []);
      } catch (err: any) {
        setError(err.message || 'Unable to load roles');
      }
    };

    loadRoles();
  }, []);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    setError('');

    try {
      const token = sessionStorage.getItem('admin_token');

      const response = await fetch('/api/user-access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to save user');
      }

      setMessage('Admin / Headmaster entry created successfully.');

      setForm({
        full_name: '',
        email_id: '',
        mobile_no: '',
        role_id: '',
        password: '',
      });
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">
          Add Admin / Headmaster
        </h1>
        <p className="text-white/60 text-sm mt-1">
          Enter details to create an Admin or Headmaster user entry.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white/10 border border-white/10 rounded-2xl p-6 space-y-5"
      >
        <div>
          <label className="block text-white text-sm mb-2">
            Full Name *
          </label>
          <input
            name="full_name"
            value={form.full_name}
            onChange={handleChange}
            required
            placeholder="Enter full name"
            className="w-full rounded-lg bg-white/10 border border-white/20 px-4 py-3 text-white placeholder:text-white/40 outline-none focus:border-cyan-400"
          />
        </div>

        <div>
          <label className="block text-white text-sm mb-2">
            Email *
          </label>
          <input
            type="email"
            name="email_id"
            value={form.email_id}
            onChange={handleChange}
            required
            placeholder="Enter email address"
            className="w-full rounded-lg bg-white/10 border border-white/20 px-4 py-3 text-white placeholder:text-white/40 outline-none focus:border-cyan-400"
          />
        </div>

        <div>
          <label className="block text-white text-sm mb-2">
            Mobile Number
          </label>
          <input
            name="mobile_no"
            value={form.mobile_no}
            onChange={handleChange}
            placeholder="Enter mobile number"
            className="w-full rounded-lg bg-white/10 border border-white/20 px-4 py-3 text-white placeholder:text-white/40 outline-none focus:border-cyan-400"
          />
        </div>

        <div>
          <label className="block text-white text-sm mb-2">
            Role *
          </label>
          <select
            name="role_id"
            value={form.role_id}
            onChange={handleChange}
            required
            className="w-full rounded-lg bg-slate-800 border border-white/20 px-4 py-3 text-white outline-none focus:border-cyan-400"
          >
            <option value="">Select Role</option>
            {roles.map((role) => (
              <option key={role.role_id} value={role.role_id}>
                {role.role_name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-white text-sm mb-2">
            Initial Password *
          </label>
          <input
            type="password"
            name="password"
            value={form.password}
            onChange={handleChange}
            required
            minLength={8}
            placeholder="Minimum 8 characters"
            className="w-full rounded-lg bg-white/10 border border-white/20 px-4 py-3 text-white placeholder:text-white/40 outline-none focus:border-cyan-400"
          />
        </div>

        {error && (
          <p className="text-red-300 text-sm">{error}</p>
        )}

        {message && (
          <p className="text-green-300 text-sm">{message}</p>
        )}

        <button
          type="submit"
          disabled={loading || roles.length === 0}
          className="w-full rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {loading ? 'Saving...' : 'Create Entry'}
        </button>
      </form>
    </div>
  );
}