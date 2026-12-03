
'use client';

import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Users, X, Trash2 } from 'lucide-react';

const ACTIVITIES = [
  { label: 'Games', value: 'GAMES', type: 'games' },
  { label: 'Library', value: 'LIBRARY', type: 'library' },
  { label: 'Lab', value: 'LAB', type: 'lab' },
];

export default function TimetableCellPicker({
  isOpen,
  cell,
  assignments = [],
  onSave,
  onCancel,
}) {
  const [selectionType, setSelectionType] = useState('subject');
  const [subject, setSubject] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [activity, setActivity] = useState('');

  const uniqueSubjects = useMemo(() => {
    return [
      ...new Set(
        assignments
          .map((item) => item.subject_name)
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b));
  }, [assignments]);

  const teacherOptions = useMemo(() => {
    if (!subject) return [];

    return assignments.filter(
      (item) =>
        item.subject_name === subject &&
        item.teacher_id &&
        String(item.record_status || 'Active').toLowerCase() === 'active'
    );
  }, [assignments, subject]);

  useEffect(() => {
    if (!isOpen || !cell) return;

    const current = cell.current;

    if (current?.activity_type) {
      setSelectionType('activity');
      setActivity(
        current.subject_name?.toUpperCase() || 'GAMES'
      );
      setSubject('');
      setTeacherId('');
    } else if (current?.subject_name) {
      setSelectionType('subject');
      setSubject(current.subject_name);
      setTeacherId(current.teacher_id || '');
      setActivity('');
    } else {
      setSelectionType('subject');
      setSubject('');
      setTeacherId('');
      setActivity('');
    }
  }, [isOpen, cell]);

  useEffect(() => {
    if (!teacherId) return;

    const validTeacher = teacherOptions.some(
      (item) => String(item.teacher_id) === String(teacherId)
    );

    if (!validTeacher) {
      setTeacherId('');
    }
  }, [subject, teacherOptions, teacherId]);

  if (!isOpen || !cell) return null;

  const selectedActivity = ACTIVITIES.find(
    (item) => item.value === activity
  );

  const canSave =
    selectionType === 'subject'
      ? Boolean(subject && teacherId)
      : Boolean(selectedActivity);

  const handleSave = () => {
    if (!canSave) return;

    if (selectionType === 'subject') {
      onSave(subject, teacherId, null);
      return;
    }

    onSave(
      selectedActivity.value,
      'ACTIVITY',
      selectedActivity.type
    );
  };

  const handleRemove = () => {
    onSave('', '', null);
  };

  const cellDescription = cell.bulk
    ? 'Apply the same assignment to all selected cells'
    : `Day ${cell.day_of_week}, Period ${cell.period_no}`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-md bg-gray-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {cell.bulk ? 'Bulk Assignment' : 'Timetable Assignment'}
            </h2>

            <p className="text-xs text-white/50 mt-1">
              {cellDescription}
            </p>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-lg text-white/50 hover:text-white hover:bg-white/10"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-2 gap-2 p-1 bg-white/5 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setSelectionType('subject');
                setActivity('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition ${
                selectionType === 'subject'
                  ? 'bg-blue-600 text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <BookOpen size={15} />
              Subject
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectionType('activity');
                setSubject('');
                setTeacherId('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition ${
                selectionType === 'activity'
                  ? 'bg-purple-600 text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <Users size={15} />
              Activity
            </button>
          </div>

          {selectionType === 'subject' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-white/70 mb-2">
                  Select Subject
                </label>

                <select
                  value={subject}
                  onChange={(event) => {
                    setSubject(event.target.value);
                    setTeacherId('');
                  }}
                  className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white text-sm focus:outline-none focus:border-blue-400"
                >
                  <option value="" className="text-gray-900">
                    Choose Subject
                  </option>

                  {uniqueSubjects.map((item) => (
                    <option
                      key={item}
                      value={item}
                      className="text-gray-900"
                    >
                      {item}
                    </option>
                  ))}
                </select>

                {uniqueSubjects.length === 0 && (
                  <p className="text-xs text-amber-300 mt-2">
                    No subject assignments found for this class and section.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm text-white/70 mb-2">
                  Select Teacher
                </label>

                <select
                  value={teacherId}
                  onChange={(event) =>
                    setTeacherId(event.target.value)
                  }
                  disabled={!subject}
                  className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white text-sm focus:outline-none focus:border-blue-400 disabled:opacity-40"
                >
                  <option value="" className="text-gray-900">
                    {subject
                      ? 'Choose Teacher'
                      : 'Select subject first'}
                  </option>

                  {teacherOptions.map((teacher) => (
                    <option
                      key={`${teacher.teacher_id}-${teacher.subject_name}`}
                      value={teacher.teacher_id}
                      className="text-gray-900"
                    >
                      {teacher.teacher_name || teacher.teacher_id}
                      {' '}
                      ({teacher.teacher_id})
                    </option>
                  ))}
                </select>

                {subject && teacherOptions.length === 0 && (
                  <p className="text-xs text-amber-300 mt-2">
                    No eligible teacher found for this subject.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-sm text-white/70 mb-2">
                Select Activity
              </label>

              <select
                value={activity}
                onChange={(event) =>
                  setActivity(event.target.value)
                }
                className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white text-sm focus:outline-none focus:border-purple-400"
              >
                <option value="" className="text-gray-900">
                  Choose Activity
                </option>

                {ACTIVITIES.map((item) => (
                  <option
                    key={item.value}
                    value={item.value}
                    className="text-gray-900"
                  >
                    {item.label}
                  </option>
                ))}
              </select>

              <p className="text-xs text-white/40 mt-2">
                Activities are saved using the system's ACTIVITY assignment value.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-white/10">
          <button
            type="button"
            onClick={handleRemove}
            className="px-3 py-2.5 rounded-lg text-sm font-medium text-red-400 hover:bg-red-500/10 flex items-center gap-2"
          >
            <Trash2 size={15} />
            Remove
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 rounded-lg text-sm text-white/70 bg-white/10 hover:bg-white/20"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={!canSave}
              className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {cell.bulk ? 'Apply to Selected' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
