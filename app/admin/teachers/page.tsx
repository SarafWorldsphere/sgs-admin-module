
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Pencil, Trash2, Eye, BookOpen } from 'lucide-react';
import ConfirmModal from '../../../components/ConfirmModal';
import AlertModal from '../../../components/AlertModal';
import ViewModal from '../../../components/ViewModal';
import { formatClassName } from '../../../lib/format-class-name';
import { fetchWithAuth } from '../../../lib/fetchWithAuth';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || '/admin/api';

export default function TeachersPage() {
  const router = useRouter();

  const [teachers, setTeachers] = useState([]);
  const [availableClasses, setAvailableClasses] = useState([]);
  const [availableSections, setAvailableSections] = useState([]);
  const [loadingSections, setLoadingSections] = useState(false);

  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewTeacher, setViewTeacher] = useState(null);

  const [alertState, setAlertState] = useState({
    isOpen: false,
    title: '',
    message: '',
    variant: 'error',
  });

  const [statsData, setStatsData] = useState({
    total: 0,
    active: 0,
    inactive: 0,
  });

  const showAlert = (message, variant = 'error', title = 'Error') => {
    setAlertState({
      isOpen: true,
      title,
      message,
      variant,
    });
  };

  const closeAlert = () => {
    setAlertState({
      isOpen: false,
      title: '',
      message: '',
      variant: 'error',
    });
  };

  useEffect(() => {
    fetchTeachers();
    fetchClasses();
    fetchStats();
  }, []);

  const fetchTeachers = async () => {
    try {
      setLoading(true);

      const response = await fetchWithAuth(`${API_BASE_URL}/teachers`);
      const data = await response.json();

      setTeachers(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching teachers:', error);
      setTeachers([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchClasses = async () => {
    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/classes`);
      const data = await response.json();

      setAvailableClasses(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching classes:', error);
    }
  };

  const fetchStats = async () => {
    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/teachers/stats`);
      const data = await response.json();

      setStatsData({
        total: Number(data.total) || 0,
        active: Number(data.active) || 0,
        inactive: Number(data.inactive) || 0,
      });
    } catch (error) {
      console.error('Error fetching teacher stats:', error);
    }
  };

  const handleToggleStatus = async (teacher) => {
    const currentStatus =
      teacher.status || (teacher.is_active ? 'Active' : 'Inactive');

    const newStatus =
      currentStatus === 'Active' ? 'Inactive' : 'Active';

    setTeachers((prev) =>
      prev.map((t) =>
        t.teacher_id === teacher.teacher_id
          ? {
              ...t,
              status: newStatus,
              is_active: newStatus === 'Active',
            }
          : t
      )
    );

    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/teachers`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          teacher_id: teacher.teacher_id || teacher.id,
          status: newStatus,
        }),
      });

      if (!response.ok) {
        setTeachers((prev) =>
          prev.map((t) =>
            t.teacher_id === teacher.teacher_id
              ? {
                  ...t,
                  status: currentStatus,
                  is_active: currentStatus === 'Active',
                }
              : t
          )
        );

        const err = await response.json();

        showAlert(
          err.error || 'Failed to update status',
          'error',
          'Update Failed'
        );
        return;
      }

      fetchTeachers();
      fetchStats();
    } catch (error) {
      console.error('Toggle error:', error);

      setTeachers((prev) =>
        prev.map((t) =>
          t.teacher_id === teacher.teacher_id
            ? {
                ...t,
                status: currentStatus,
                is_active: currentStatus === 'Active',
              }
            : t
        )
      );

      showAlert(
        'Network error. Please try again.',
        'error',
        'Network Error'
      );
    }
  };

  const handleDelete = (id) => {
    setDeleteTarget(id);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    try {
      await fetchWithAuth(
        `${API_BASE_URL}/teachers?id=${deleteTarget}`,
        { method: 'DELETE' }
      );

      fetchTeachers();
      fetchStats();
    } catch (error) {
      console.error('Error deleting teacher:', error);

      showAlert(
        'Could not delete the teacher. Please try again.',
        'error',
        'Delete Failed'
      );
    } finally {
      setDeleteTarget(null);
    }
  };

  const filteredTeachers = Array.isArray(teachers)
    ? teachers.filter((t) => {
        const term = searchTerm.toLowerCase();
        const idStr = t.id ? String(t.id) : '';
        const nameStr = t.name || t.full_name || '';
        const subjectStr = t.subject || '';

        return (
          nameStr.toLowerCase().includes(term) ||
          idStr.toLowerCase().includes(term) ||
          subjectStr.toLowerCase().includes(term)
        );
      })
    : [];

  const stats = statsData;

  // Format each class assignment.
  const formatAssignment = (a) => {
    const className = a.class_id
      ? formatClassName(
          availableClasses.find(
            (c) => String(c.class_id) === String(a.class_id)
          )?.class_name || a.class_id
        )
      : '';

    const sectionPart = a.section ? ` ${a.section}` : '';

    const classTeacherPart = a.is_class_teacher
      ? ' (Class Teacher)'
      : '';

    const subjectList = Array.isArray(a.subjects)
      ? a.subjects.filter(Boolean).join(', ')
      : a.subjects || '';

    const subjectPart = subjectList
      ? ` (${subjectList})`
      : '';

    return `${className}${sectionPart}${classTeacherPart}${subjectPart}`;
  };

  const formatAllAssignments = (assignments) => {
    if (!Array.isArray(assignments) || assignments.length === 0) {
      return '-';
    }

    return assignments.map(formatAssignment).join(' • ');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-6">
      <div className="mx-auto max-w-7xl">

        {/* Page Header */}
        <div className="mb-6 sm:mb-8">
          <h1 className="mb-2 flex items-center gap-2 text-2xl font-bold text-white sm:gap-3 sm:text-3xl">
            <BookOpen className="h-6 w-6 flex-shrink-0 text-blue-400 sm:h-8 sm:w-8" />
            <span className="truncate">Teacher Management</span>
          </h1>

          <p className="text-sm text-white/60 sm:text-base">
            Manage all teachers, track their progress, and update records
          </p>
        </div>

        {/* Stat Cards */}
        <div className="mb-6 grid grid-cols-1 gap-3 sm:mb-8 sm:grid-cols-2 sm:gap-6 md:grid-cols-3">
          <div className="rounded-2xl bg-gradient-to-r from-blue-500 to-cyan-500 p-4 sm:p-6">
            <p className="text-sm text-white/80">Total Teachers</p>
            <p className="text-3xl font-bold text-white sm:text-4xl">
              {stats.total}
            </p>
            <p className="mt-2 text-xs text-white/60 sm:text-sm">
              Enrolled this year
            </p>
          </div>

          <div className="rounded-2xl bg-gradient-to-r from-green-500 to-emerald-500 p-4 sm:p-6">
            <p className="text-sm text-white/80">Active Teachers</p>
            <p className="text-3xl font-bold text-white sm:text-4xl">
              {stats.active}
            </p>
            <p className="mt-2 text-xs text-white/60 sm:text-sm">
              Currently teaching
            </p>
          </div>

          <div className="rounded-2xl bg-gradient-to-r from-orange-500 to-red-500 p-4 sm:col-span-2 sm:p-6 md:col-span-1">
            <p className="text-sm text-white/80">Inactive Teachers</p>
            <p className="text-3xl font-bold text-white sm:text-4xl">
              {stats.inactive}
            </p>
            <p className="mt-2 text-xs text-white/60 sm:text-sm">
              Not currently teaching
            </p>
          </div>
        </div>

        {/* Add Teacher */}
        <div className="mb-6 flex flex-col flex-wrap gap-3 sm:flex-row sm:gap-4">
          <button
            type="button"
            onClick={() => router.push('/admin/teachers/new')}
            className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 px-5 py-2.5 font-semibold text-white transition hover:shadow-lg sm:px-6"
          >
            <Plus size={18} />
            Add Teacher
          </button>
        </div>

        {/* Search */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:gap-4">
          <div className="relative min-w-0 flex-1">
            <input
              type="text"
              placeholder="Search by name, ID, or subject..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder-white/40 focus:border-white/40 focus:outline-none"
            />
          </div>
        </div>

        {/* Compact Teacher Table */}
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] table-fixed">

              <colgroup>
                <col className="w-[7%]" />
                <col className="w-[17%]" />
                <col className="w-[39%]" />
                <col className="w-[12%]" />
                <col className="w-[13%]" />
                <col className="w-[12%]" />
              </colgroup>

              <thead className="bg-white/10">
                <tr>
                  <th className="px-3 py-3 text-left text-xs font-semibold text-white sm:px-4 sm:text-sm">
                    ID
                  </th>

                  <th className="px-3 py-3 text-left text-xs font-semibold text-white sm:px-4 sm:text-sm">
                    Name
                  </th>

                  <th className="px-3 py-3 text-left text-xs font-semibold text-white sm:px-4 sm:text-sm">
                    Assignments
                  </th>

                  <th className="px-3 py-3 text-left text-xs font-semibold text-white sm:px-4 sm:text-sm">
                    Role
                  </th>

                  <th className="px-3 py-3 text-left text-xs font-semibold text-white sm:px-4 sm:text-sm">
                    Status
                  </th>

                  <th className="px-3 py-3 text-center text-xs font-semibold text-white sm:px-4 sm:text-sm">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-white/10">
                {loading ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-white/60"
                    >
                      Loading...
                    </td>
                  </tr>
                ) : filteredTeachers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-white/60"
                    >
                      {searchTerm
                        ? 'No teachers match your search'
                        : 'No teachers found'}
                    </td>
                  </tr>
                ) : (
                  filteredTeachers.map((teacher, idx) => {
                    const isActive = teacher.is_active === true;

                    return (
                      <tr
                        key={teacher.id || teacher.teacher_id || idx}
                        className="border-t border-white/10 transition hover:bg-white/5"
                      >
                        {/* ID */}
                        <td className="whitespace-nowrap px-3 py-4 text-xs text-white/80 sm:px-4 sm:text-sm">
                          {teacher.id || teacher.teacher_id || '-'}
                        </td>

                        {/* Name */}
                        <td className="break-words px-3 py-4 text-xs font-semibold text-white sm:px-4 sm:text-sm">
                          {teacher.name || teacher.full_name || '-'}
                        </td>

                        {/* Assignments - wider column */}
                        <td className="px-3 py-4 text-xs leading-5 text-white/80 sm:px-4 sm:text-sm">
                          <div className="max-w-full whitespace-normal break-words">
                            {formatAllAssignments(teacher.assignments)}
                          </div>
                        </td>

                        {/* Role */}
                        <td className="break-words px-3 py-4 text-xs text-white/80 sm:px-4 sm:text-sm">
                          {teacher.role || 'Teacher'}
                        </td>

                        {/* Status */}
                        <td className="px-3 py-4">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(teacher)}
                            className={`whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold transition sm:px-3 sm:text-sm ${
                              isActive
                                ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                                : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                            }`}
                          >
                            {isActive ? '● Active' : '○ Inactive'}
                          </button>
                        </td>

                        {/* Actions */}
                        <td className="px-2 py-4 sm:px-3">
                          <div className="flex items-center justify-center gap-1.5 sm:gap-2">

                            <button
                              type="button"
                              onClick={() => setViewTeacher(teacher)}
                              className="rounded-lg bg-gray-500/20 p-1.5 text-gray-300 transition hover:bg-gray-500/30 sm:p-2"
                              title="View details"
                            >
                              <Eye size={16} />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                router.push(
                                  `/admin/teachers/${encodeURIComponent(
                                    teacher.teacher_id || teacher.id
                                  )}/edit`
                                )
                              }
                              className="rounded-lg bg-blue-500/20 p-1.5 text-blue-400 transition hover:bg-blue-500/30 sm:p-2"
                              title="Modify"
                            >
                              <Pencil size={16} />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleDelete(
                                  teacher.id || teacher.teacher_id
                                )
                              }
                              className="rounded-lg bg-red-500/20 p-1.5 text-red-400 transition hover:bg-red-500/30 sm:p-2"
                              title="Delete"
                            >
                              <Trash2 size={16} />
                            </button>

                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Delete Teacher?"
        message={`Are you sure you want to delete teacher ${deleteTarget || ''}? This action cannot be undone.`}
        confirmText="Yes, Delete"
        cancelText="Cancel"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* View Teacher Details - Full information retained */}
      <ViewModal
        isOpen={!!viewTeacher}
        title={
          viewTeacher
            ? `${viewTeacher.name || viewTeacher.full_name || ''} — ${viewTeacher.teacher_id || viewTeacher.id || ''}`
            : ''
        }
        sections={
          viewTeacher
            ? [
                {
                  title: 'Teacher Information',
                  fields: [
                    {
                      label: 'Teacher ID',
                      value: viewTeacher.teacher_id || viewTeacher.id,
                    },
                    {
                      label: 'Name',
                      value: viewTeacher.name || viewTeacher.full_name,
                    },
                    {
                      label: 'Qualification',
                      value: viewTeacher.qualification,
                    },
                    {
                      label: 'Role',
                      value: viewTeacher.role,
                    },
                    {
                      label: 'Status',
                      value:
                        viewTeacher.is_active === true
                          ? 'Active'
                          : 'Inactive',
                    },
                    {
                      label: 'Phone',
                      value: viewTeacher.contact || viewTeacher.phone,
                    },
                    {
                      label: 'Email',
                      value: viewTeacher.email || viewTeacher.email_id,
                    },
                  ],
                },
                {
                  title: 'Class Assignments',
                  fields:
                    viewTeacher.assignments &&
                    viewTeacher.assignments.length > 0
                      ? viewTeacher.assignments.map((a, i) => ({
                          label: `Assignment ${i + 1}`,
                          value: formatAssignment(a),
                          fullWidth: true,
                        }))
                      : [
                          {
                            label: 'Assignments',
                            value: 'None',
                            fullWidth: true,
                          },
                        ],
                },
              ]
            : []
        }
        onClose={() => setViewTeacher(null)}
      />

      {/* Alert */}
      <AlertModal
        isOpen={alertState.isOpen}
        title={alertState.title}
        message={alertState.message}
        variant={alertState.variant}
        onClose={closeAlert}
      />
    </div>
  );
}
