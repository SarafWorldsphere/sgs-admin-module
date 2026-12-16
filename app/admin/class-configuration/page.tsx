
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  GraduationCap,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  X,
  Search,
  AlertCircle,
  CheckCircle2,
  Layers,
} from 'lucide-react';

type ClassRow = {
  class_id: number | string;
  class_name: string;
  section_name: string | null;
  academic_year: string | null;
};

type SubjectRow = {
  subject_id: number | string;
  class_id: number | string;
  subject_name: string;
  subject_code: string | null;
};

type ClassGroup = {
  class_name: string;
  academic_year: string | null;
  sections: ClassRow[];
};

type Tab = 'classes' | 'subjects';

type ModalMode =
  | 'addClass'
  | 'addSection'
  | 'editGroup'
  | 'editSection'
  | 'addSubject'
  | 'editSubject';

const inputClass =
  'w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-3 text-sm text-white placeholder-white/40 outline-none focus:border-cyan-400 [color-scheme:dark] [&>option]:bg-slate-900 [&>option]:text-white';

const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-cyan-500 px-4 py-3 text-sm font-semibold text-white transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-40';

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-sm font-medium text-white transition hover:bg-white/15 disabled:opacity-40';

const panel = 'rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6';

async function api(path: string, method = 'GET', body?: object) {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      data?.error || data?.message || `Request failed (${response.status})`
    );
  }

  return data;
}

function sameId(a: number | string, b: number | string) {
  return String(a) === String(b);
}

export default function ClassConfigurationPage() {
  const [activeTab, setActiveTab] = useState<Tab>('classes');

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>('addClass');

  const [editingClass, setEditingClass] = useState<ClassRow | null>(null);
  const [editingSubject, setEditingSubject] = useState<SubjectRow | null>(null);
  const [editingGroup, setEditingGroup] = useState<ClassGroup | null>(null);

  const [className, setClassName] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [academicYear, setAcademicYear] = useState('');

  const [selectedClassId, setSelectedClassId] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');

  const loadData = useCallback(async () => {
    setError('');

    try {
      const [classData, subjectData] = await Promise.all([
        api('/admin/api/classes?view=management'),
        api('/admin/api/subjects?view=management'),
      ]);

      setClasses(Array.isArray(classData) ? classData : []);
      setSubjects(Array.isArray(subjectData) ? subjectData : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load configuration.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // One class group = class name + academic year.
  // Each class_master row represents one section with its own class_id.
  const classGroups = useMemo(() => {
    const groups = new Map<string, ClassGroup>();

    classes.forEach((row) => {
      const name = (row.class_name || '').trim();
      const year = (row.academic_year || '').trim();

      // Keep exact class-name/year groups separate.
      const key = JSON.stringify([name, year]);

      if (!groups.has(key)) {
        groups.set(key, {
          class_name: name,
          academic_year: row.academic_year,
          sections: [],
        });
      }

      groups.get(key)!.sections.push(row);
    });

    return Array.from(groups.values()).sort((a, b) =>
      a.class_name.localeCompare(b.class_name)
    );
  }, [classes]);

  const filteredGroups = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return classGroups;

    return classGroups.filter((group) => {
      const groupMatches = [
        group.class_name,
        group.academic_year || '',
      ].some((value) => value.toLowerCase().includes(term));

      const sectionMatches = group.sections.some((section) =>
        (section.section_name || '').toLowerCase().includes(term)
      );

      return groupMatches || sectionMatches;
    });
  }, [classGroups, search]);

  const filteredSubjects = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return subjects;

    return subjects.filter((item) => {
      const classRow = classes.find((row) =>
        sameId(row.class_id, item.class_id)
      );

      return [
        item.subject_name,
        item.subject_code || '',
        classRow?.class_name || '',
        classRow?.section_name || '',
        classRow?.academic_year || '',
      ].some((value) => value.toLowerCase().includes(term));
    });
  }, [subjects, classes, search]);

  function clearMessages() {
    setError('');
    setMessage('');
  }

  function openAddClassModal() {
    clearMessages();
    setModalMode('addClass');
    setEditingClass(null);
    setEditingSubject(null);
    setEditingGroup(null);
    setClassName('');
    setSectionName('');
    setAcademicYear('');
    setModalOpen(true);
  }

  function openAddSectionModal(group: ClassGroup) {
    clearMessages();
    setModalMode('addSection');
    setEditingClass(null);
    setEditingSubject(null);
    setEditingGroup(null);

    setSelectedClassId(String(group.sections[0]?.class_id || ''));
    setClassName(group.class_name);
    setAcademicYear(group.academic_year || '');
    setSectionName('');
    setModalOpen(true);
  }

  function openEditGroupModal(group: ClassGroup) {
    clearMessages();
    setModalMode('editGroup');
    setEditingClass(null);
    setEditingSubject(null);
    setEditingGroup(group);

    setClassName(group.class_name);
    setSectionName('');
    setAcademicYear(group.academic_year || '');
    setModalOpen(true);
  }

  function openEditSectionModal(row: ClassRow) {
    clearMessages();
    setModalMode('editSection');
    setEditingClass(row);
    setEditingSubject(null);
    setEditingGroup(null);

    setClassName(row.class_name);
    setSectionName(row.section_name || '');
    setAcademicYear(row.academic_year || '');
    setModalOpen(true);
  }

  function openSubjectModal(row?: SubjectRow) {
    clearMessages();
    setModalMode(row ? 'editSubject' : 'addSubject');
    setEditingSubject(row || null);
    setEditingClass(null);
    setEditingGroup(null);

    setSelectedClassId(
      String(row?.class_id || classes[0]?.class_id || '')
    );
    setSubjectName(row?.subject_name || '');
    setSubjectCode(row?.subject_code || '');
    setModalOpen(true);
  }

  function closeModal() {
    if (busy) return;

    setModalOpen(false);
    setEditingClass(null);
    setEditingSubject(null);
    setEditingGroup(null);
  }

  // Add a new class with its first section.
  async function saveClass(event: React.FormEvent) {
    event.preventDefault();

    if (!className.trim() || !sectionName.trim() || !academicYear.trim()) {
      setError('Class name, section name and academic year are required.');
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      await api('/admin/api/classes', 'POST', {
        class_name: className.trim(),
        section_name: sectionName.trim(),
        academic_year: academicYear.trim(),
      });

      setModalOpen(false);
      setMessage('Class added successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add class.');
    } finally {
      setBusy(false);
    }
  }

  // Update the class name for every section in this exact group.
  async function saveGroup(event: React.FormEvent) {
    event.preventDefault();

    if (!editingGroup || !className.trim() || !academicYear.trim()) {
      setError('Class name and academic year are required.');
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      await api('/admin/api/classes', 'PUT', {
        action: 'update_group',
        old_class_name: editingGroup.class_name,
        class_name: className.trim(),
        academic_year: editingGroup.academic_year || '',
      });

      setModalOpen(false);
      setMessage('Class name updated for all sections in this group.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not update class group.'
      );
    } finally {
      setBusy(false);
    }
  }

  // Update only the selected section row.
  async function saveSection(event: React.FormEvent) {
    event.preventDefault();

    if (!editingClass || !sectionName.trim()) {
      setError('Section name is required.');
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      await api('/admin/api/classes', 'PUT', {
        class_id: Number(editingClass.class_id),
        class_name: editingClass.class_name,
        section_name: sectionName.trim(),
        academic_year: editingClass.academic_year || '',
      });

      setModalOpen(false);
      setMessage('Section updated successfully.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not update section.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveAnotherSection(event: React.FormEvent) {
    event.preventDefault();

    if (!selectedClassId || !sectionName.trim()) {
      setError('Select a class and enter a section name.');
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      await api('/admin/api/sections', 'POST', {
        class_id: Number(selectedClassId),
        section_name: sectionName.trim(),
      });

      setModalOpen(false);
      setMessage('New section added successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add section.');
    } finally {
      setBusy(false);
    }
  }

  async function saveSubject(event: React.FormEvent) {
    event.preventDefault();

    if (!selectedClassId || !subjectName.trim()) {
      setError('Select a class/section and enter a subject name.');
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      if (modalMode === 'editSubject' && editingSubject) {
        await api('/admin/api/subjects', 'PUT', {
          subject_id: Number(editingSubject.subject_id),
          subject_name: subjectName.trim(),
          subject_code: subjectCode.trim(),
        });

        setMessage('Subject updated successfully.');
      } else {
        await api('/admin/api/subjects', 'POST', {
          class_id: Number(selectedClassId),
          subject_name: subjectName.trim(),
          subject_code: subjectCode.trim(),
        });

        setMessage('Subject added successfully.');
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save subject.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteSection(row: ClassRow) {
    const confirmed = window.confirm(
      `Deactivate section "${row.section_name || 'No section'}" of ${row.class_name}? This will not physically delete records.`
    );

    if (!confirmed) return;

    setBusy(true);
    clearMessages();

    try {
      await api(`/admin/api/sections?class_id=${row.class_id}`, 'DELETE');
      setMessage('Section deactivated successfully.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not deactivate section.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteSubject(row: SubjectRow) {
    const confirmed = window.confirm(
      `Deactivate subject "${row.subject_name}"?`
    );

    if (!confirmed) return;

    setBusy(true);
    clearMessages();

    try {
      await api(`/admin/api/subjects?subject_id=${row.subject_id}`, 'DELETE');
      setMessage('Subject deactivated successfully.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not deactivate subject.'
      );
    } finally {
      setBusy(false);
    }
  }

  const modalTitle: Record<ModalMode, string> = {
    addClass: 'Add Class',
    addSection: 'Add Another Section',
    editGroup: 'Edit Class Name',
    editSection: 'Edit Section',
    addSubject: 'Add Subject',
    editSubject: 'Edit Subject',
  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-cyan-300">
              School administration
            </p>
            <h1 className="text-3xl font-bold">Class Configuration</h1>
            <p className="mt-2 text-sm text-slate-300">
              Manage classes, sections and subjects.
            </p>
          </div>

          <button
            type="button"
            className={secondaryButton}
            disabled={busy || loading}
            onClick={() => {
              setLoading(true);
              void loadData();
            }}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </header>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-red-400/40 bg-red-950/60 p-4 text-sm text-red-100"
          >
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        {message && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-emerald-400/30 bg-emerald-950/50 p-4 text-sm text-emerald-100"
          >
            <CheckCircle2 size={18} />
            {message}
          </div>
        )}

        {/* Two tabs only */}
        <section className={panel}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('classes');
                setSearch('');
                clearMessages();
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition ${
                activeTab === 'classes'
                  ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-lg'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <GraduationCap size={17} />
              Classes & Sections
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('subjects');
                setSearch('');
                clearMessages();
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition ${
                activeTab === 'subjects'
                  ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-lg'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <BookOpen size={17} />
              Subjects
            </button>
          </div>
        </section>

        <section className={panel}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">
                {activeTab === 'classes' ? 'Classes & Sections' : 'Subjects'}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {activeTab === 'classes'
                  ? 'Manage each class and its sections together.'
                  : 'Manage subjects for each class and section.'}
              </p>
            </div>

            <button
              type="button"
              className={primaryButton}
              disabled={
                busy ||
                loading ||
                (activeTab === 'subjects' && classes.length === 0)
              }
              onClick={() => {
                if (activeTab === 'classes') openAddClassModal();
                else openSubjectModal();
              }}
            >
              <Plus size={17} />
              {activeTab === 'classes' ? 'Add Class' : 'Add Subject'}
            </button>
          </div>

          <div className="relative mb-5">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              className={`${inputClass} pl-10`}
              placeholder={
                activeTab === 'classes'
                  ? 'Search class, section or academic year...'
                  : 'Search subject, class or section...'
              }
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          {loading ? (
            <p role="status" className="py-10 text-center text-sm text-slate-300">
              Loading class configuration...
            </p>
          ) : activeTab === 'classes' ? (
            <div className="space-y-4">
              {filteredGroups.map((group) => (
                <div
                  key={JSON.stringify([
                    group.class_name,
                    group.academic_year || '',
                  ])}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/30"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-white/5 px-4 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <GraduationCap size={19} className="text-cyan-300" />
                        <h3 className="font-semibold">{group.class_name}</h3>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Academic Year: {group.academic_year || '—'}
                        {' · '}
                        {group.sections.length} section(s)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={secondaryButton}
                        disabled={busy}
                        onClick={() => openEditGroupModal(group)}
                      >
                        <Pencil size={15} />
                        Edit Class
                      </button>

                      <button
                        type="button"
                        className={secondaryButton}
                        disabled={busy}
                        onClick={() => openAddSectionModal(group)}
                      >
                        <Plus size={16} />
                        Add Another Section
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-white/5">
                    {group.sections.map((row) => (
                      <div
                        key={String(row.class_id)}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 hover:bg-white/5"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-300">
                            <Layers size={18} />
                          </div>
                          <div>
                            <p className="text-sm font-medium">
                              Section {row.section_name || '—'}
                            </p>
                            <p className="text-xs text-slate-400">
                              Section ID: {row.class_id}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            title="Edit this section"
                            className="rounded-lg p-2 text-cyan-300 hover:bg-white/10"
                            disabled={busy}
                            onClick={() => openEditSectionModal(row)}
                          >
                            <Pencil size={17} />
                          </button>

                          <button
                            type="button"
                            title="Deactivate section"
                            className="rounded-lg p-2 text-red-300 hover:bg-white/10"
                            disabled={busy}
                            onClick={() => void deleteSection(row)}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {filteredGroups.length === 0 && (
                <p className="py-10 text-center text-sm text-slate-400">
                  No classes or sections found.
                </p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                    <th className="px-3 py-4">Subject ID</th>
                    <th className="px-3 py-4">Subject name</th>
                    <th className="px-3 py-4">Subject code</th>
                    <th className="px-3 py-4">Class / Section</th>
                    <th className="px-3 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubjects.map((row) => {
                    const classRow = classes.find((item) =>
                      sameId(item.class_id, row.class_id)
                    );

                    return (
                      <tr
                        key={String(row.subject_id)}
                        className="border-b border-white/5 hover:bg-white/5"
                      >
                        <td className="px-3 py-4 text-slate-400">
                          {row.subject_id}
                        </td>
                        <td className="px-3 py-4 font-medium">
                          {row.subject_name}
                        </td>
                        <td className="px-3 py-4">
                          {row.subject_code || '—'}
                        </td>
                        <td className="px-3 py-4">
                          {classRow
                            ? `${classRow.class_name} - ${classRow.section_name || 'No section'} (${classRow.academic_year || '—'})`
                            : `Class ID ${row.class_id}`}
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              title="Edit subject"
                              className="rounded-lg p-2 text-cyan-300 hover:bg-white/10"
                              disabled={busy}
                              onClick={() => openSubjectModal(row)}
                            >
                              <Pencil size={17} />
                            </button>
                            <button
                              type="button"
                              title="Deactivate subject"
                              className="rounded-lg p-2 text-red-300 hover:bg-white/10"
                              disabled={busy}
                              onClick={() => void deleteSubject(row)}
                            >
                              <Trash2 size={17} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredSubjects.length === 0 && (
                <p className="py-10 text-center text-sm text-slate-400">
                  No subjects found.
                </p>
              )}
            </div>
          )}
        </section>

        {/* Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
            <div className="my-8 w-full max-w-xl rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
              <div className="mb-6 flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">
                  {modalTitle[modalMode]}
                </h2>

                <button
                  type="button"
                  className="rounded-lg p-2 text-slate-300 hover:bg-white/10"
                  onClick={closeModal}
                  disabled={busy}
                  aria-label="Close dialog"
                >
                  <X size={19} />
                </button>
              </div>

              {modalMode === 'addClass' && (
                <form onSubmit={saveClass} className="space-y-4">
                  <label className="block space-y-2 text-sm">
                    Class name
                    <input
                      className={inputClass}
                      required
                      maxLength={100}
                      placeholder="Example: Class 1"
                      value={className}
                      onChange={(event) => setClassName(event.target.value)}
                    />
                  </label>

                  <label className="block space-y-2 text-sm">
                    First section name
                    <input
                      className={inputClass}
                      required
                      maxLength={50}
                      placeholder="Example: A"
                      value={sectionName}
                      onChange={(event) => setSectionName(event.target.value)}
                    />
                  </label>

                  <label className="block space-y-2 text-sm">
                    Academic year
                    <input
                      className={inputClass}
                      required
                      maxLength={20}
                      placeholder="Example: 2026-27"
                      value={academicYear}
                      onChange={(event) => setAcademicYear(event.target.value)}
                    />
                  </label>

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={closeModal}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button className={primaryButton} disabled={busy}>
                      {busy ? 'Saving...' : 'Save Class'}
                    </button>
                  </div>
                </form>
              )}

              {modalMode === 'editGroup' && (
                <form onSubmit={saveGroup} className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
                    <p className="text-slate-400">Current class name</p>
                    <p className="mt-1 font-semibold text-white">
                      {editingGroup?.class_name}
                    </p>
                    <p className="mt-2 text-xs text-slate-400">
                      Academic Year: {editingGroup?.academic_year || '—'}
                    </p>
                    <p className="mt-2 text-xs text-cyan-200">
                      All {editingGroup?.sections.length || 0} sections in this
                      class group will receive the new class name. Section
                      names and IDs will remain unchanged.
                    </p>
                  </div>

                  <label className="block space-y-2 text-sm">
                    New class name
                    <input
                      className={inputClass}
                      required
                      maxLength={100}
                      value={className}
                      onChange={(event) => setClassName(event.target.value)}
                    />
                  </label>

                  <label className="block space-y-2 text-sm">
                    Academic year
                    <input
                      className={inputClass}
                      value={academicYear}
                      disabled
                      readOnly
                    />
                  </label>

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={closeModal}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button className={primaryButton} disabled={busy}>
                      {busy ? 'Updating...' : 'Update Class Group'}
                    </button>
                  </div>
                </form>
              )}

              {modalMode === 'editSection' && (
                <form onSubmit={saveSection} className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
                    <p className="text-slate-400">Class</p>
                    <p className="mt-1 font-semibold text-white">
                      {editingClass?.class_name}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Academic Year: {editingClass?.academic_year || '—'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Section ID: {editingClass?.class_id}
                    </p>
                  </div>

                  <label className="block space-y-2 text-sm">
                    Section name
                    <input
                      className={inputClass}
                      required
                      maxLength={50}
                      value={sectionName}
                      onChange={(event) => setSectionName(event.target.value)}
                    />
                  </label>

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={closeModal}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button className={primaryButton} disabled={busy}>
                      {busy ? 'Updating...' : 'Update Section'}
                    </button>
                  </div>
                </form>
              )}

              {modalMode === 'addSection' && (
                <form onSubmit={saveAnotherSection} className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
                    <p className="text-slate-400">Selected class</p>
                    <p className="mt-1 font-semibold text-white">{className}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      Academic Year: {academicYear || '—'}
                    </p>
                  </div>

                  <label className="block space-y-2 text-sm">
                    New section name
                    <input
                      className={inputClass}
                      required
                      maxLength={50}
                      placeholder="Example: B"
                      value={sectionName}
                      onChange={(event) => setSectionName(event.target.value)}
                    />
                  </label>

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={closeModal}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button
                      className={primaryButton}
                      disabled={busy || !selectedClassId}
                    >
                      {busy ? 'Saving...' : 'Add Section'}
                    </button>
                  </div>
                </form>
              )}

              {(modalMode === 'addSubject' ||
                modalMode === 'editSubject') && (
                <form onSubmit={saveSubject} className="space-y-4">
                  <label className="block space-y-2 text-sm">
                    Class / Section
                    <select
                      className={inputClass}
                      required
                      value={selectedClassId}
                      onChange={(event) =>
                        setSelectedClassId(event.target.value)
                      }
                      disabled={modalMode === 'editSubject'}
                    >
                      <option value="">Choose class / section</option>
                      {classes.map((item) => (
                        <option
                          key={String(item.class_id)}
                          value={item.class_id}
                        >
                          {item.class_name} - {item.section_name || 'No section'} (
                          {item.academic_year || 'No year'})
                        </option>
                      ))}
                    </select>
                    {modalMode === 'editSubject' && (
                      <p className="text-xs text-slate-400">
                        Class / Section cannot be changed while editing a
                        subject.
                      </p>
                    )}
                  </label>

                  <label className="block space-y-2 text-sm">
                    Subject name
                    <input
                      className={inputClass}
                      required
                      maxLength={150}
                      placeholder="Example: Mathematics"
                      value={subjectName}
                      onChange={(event) => setSubjectName(event.target.value)}
                    />
                  </label>

                  <label className="block space-y-2 text-sm">
                    Subject code (optional)
                    <input
                      className={inputClass}
                      maxLength={50}
                      placeholder="Example: MATH01"
                      value={subjectCode}
                      onChange={(event) => setSubjectCode(event.target.value)}
                    />
                  </label>

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={closeModal}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button
                      className={primaryButton}
                      disabled={busy || !selectedClassId}
                    >
                      {busy ? 'Saving...' : 'Save Subject'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
