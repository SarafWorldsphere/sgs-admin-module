'use client';

import { useState } from 'react';
import { X } from 'lucide-react';

export default function BulkTeacherAssignmentModal({ teachers, subjects, classSections, saving, onSave, onClose }) {
  const [teacherId, setTeacherId] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [selectedTargets, setSelectedTargets] = useState([]);

  const toggleTarget = (target) => {
    const key = `${target.class_id}::${target.section}`;
    setSelectedTargets((current) => current.some((item) => `${item.class_id}::${item.section}` === key)
      ? current.filter((item) => `${item.class_id}::${item.section}` !== key)
      : [...current, target]);
  };

  const submit = () => {
    if (teacherId && subjectName && selectedTargets.length > 0) {
      onSave({ teacher_id: teacherId, subject_name: subjectName, assignments: selectedTargets });
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-gray-900 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Bulk Teacher Assignment</h2>
            <p className="mt-1 text-sm text-white/60">Assign one teacher and subject to multiple class sections.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-white/80">
              Teacher
              <select value={teacherId} onChange={(event) => setTeacherId(event.target.value)} className="mt-1 w-full rounded-lg border border-white/20 bg-gray-800 px-3 py-2 text-white">
                <option value="">Select teacher</option>
                {teachers.map((teacher) => {
                  const id = String(teacher.teacher_id ?? teacher.id);
                  return <option key={id} value={id}>{teacher.name || teacher.full_name} ({teacher.teacher_code || teacher.id || id})</option>;
                })}
              </select>
            </label>
            <label className="text-sm text-white/80">
              Subject
              <select value={subjectName} onChange={(event) => setSubjectName(event.target.value)} className="mt-1 w-full rounded-lg border border-white/20 bg-gray-800 px-3 py-2 text-white">
                <option value="">Select subject</option>
                {subjects.map((subject) => <option key={subject.subject_name} value={subject.subject_name}>{subject.subject_name}</option>)}
              </select>
            </label>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-white/80">Class sections</legend>
            <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-white/10 p-2">
              {classSections.length === 0 ? (
                <p className="p-3 text-sm text-white/50">No class sections are available.</p>
              ) : classSections.map((target) => {
                const checked = selectedTargets.some((item) => item.class_id === target.class_id && item.section === target.section);
                return (
                  <label key={`${target.class_id}::${target.section}`} className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm text-white/80 hover:bg-white/5">
                    <input type="checkbox" checked={checked} onChange={() => toggleTarget({ class_id: target.class_id, section: target.section })} />
                    <span>{target.class_name} · Section {target.section}</span>
                  </label>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-white/50">The subject must be active in every selected class. Existing assignments are left unchanged.</p>
          </fieldset>
        </div>

        <div className="flex justify-end gap-3 border-t border-white/10 px-6 py-4">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20 disabled:opacity-50">Cancel</button>
          <button type="button" onClick={submit} disabled={saving || !teacherId || !subjectName || selectedTargets.length === 0} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
            {saving ? 'Assigning…' : `Assign to ${selectedTargets.length || 0} section(s)`}
          </button>
        </div>
      </div>
    </div>
  );
}
