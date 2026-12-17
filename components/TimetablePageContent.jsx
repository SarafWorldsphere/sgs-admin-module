'use client';

import { useState, useEffect } from 'react';
import { Save, AlertCircle, RefreshCw, BookOpen, User, Download, Upload } from 'lucide-react';
import TimetableGrid from './TimetableGrid';
import AlertModal from './AlertModal';
import BulkTeacherAssignmentModal from './BulkTeacherAssignmentModal';
import { formatClassName } from '../lib/format-class-name';
import { fetchWithAuth } from '../lib/fetchWithAuth';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || '/admin/api';
const DEFAULT_YEAR = '2026-27';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ACTIVITY_NAMES = new Set(['GAMES', 'LIBRARY', 'LAB']);
const subjectKey = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const teacherKey = (value) => String(value || '').trim().toLocaleLowerCase();

export default function TimetablePageContent() {
  const [viewMode, setViewMode] = useState('class');

  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSection, setSelectedSection] = useState('');

  const [teachers, setTeachers] = useState([]);
  const [selectedTeacher, setSelectedTeacher] = useState('');

  const [timetable, setTimetable] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkClassSections, setBulkClassSections] = useState([]);
  const [bulkSubjects, setBulkSubjects] = useState([]);

  const [alertState, setAlertState] = useState({ isOpen: false, title: '', message: '', variant: 'info' });
  const showAlert = (message, variant = 'error', title = 'Error') => setAlertState({ isOpen: true, title, message, variant });
  const closeAlert = () => setAlertState({ isOpen: false, title: '', message: '', variant: 'info' });

  // The grouped classes response includes section_rows with one row per
  // configured Class + Section. Resolve the exact class_id after selection.
  const classRows = classes.flatMap((group) =>
    Array.isArray(group.section_rows) ? group.section_rows : []
  );
  const classNames = [...new Set(classes.map((group) => String(group.class_name || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const availableSections = [...new Set(
    classRows
      .filter((row) => String(row.class_name || '').trim() === String(selectedClass).trim())
      .map((row) => String(row.section_name || '').trim())
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b));
  const selectedClassRows = classRows.filter((row) =>
    String(row.class_name || '').trim() === String(selectedClass).trim()
    && String(row.section_name || '').trim() === String(selectedSection).trim()
  );
  const selectedClassRow = selectedClassRows.find((row) => String(row.academic_year || '') === DEFAULT_YEAR)
    || selectedClassRows[0]
    || null;
  const selectedClassId = selectedClassRow?.class_id || '';
  const selectedAcademicYear = selectedClassRow?.academic_year || DEFAULT_YEAR;

  useEffect(() => {
    (async () => {
      try {
        const [cRes, tRes] = await Promise.all([
          fetchWithAuth(`${API_BASE_URL}/classes`),
          fetchWithAuth(`${API_BASE_URL}/teachers`)
        ]);
        const cData = await cRes.json();
        const tData = await tRes.json();
        setClasses(Array.isArray(cData) ? cData : []);
        setTeachers(Array.isArray(tData) ? tData : []);
      } catch (err) {
        // fetchWithAuth handles 401 redirects. We only log actual network errors here.
        console.error('Error loading initial data:', err);
      }
    })();
  }, []);

  useEffect(() => {
    if (viewMode === 'class') {
      if (!selectedClass || !selectedSection || !selectedClassId) {
        setTimetable(null);
        setAssignments([]);
        return;
      }
      (async () => {
        setLoading(true);
        setHasUnsavedChanges(false);
        try {
          const [ttRes, asRes] = await Promise.all([
            fetchWithAuth(`${API_BASE_URL}/timetable?class_id=${selectedClassId}&section=${selectedSection}&academic_year=${encodeURIComponent(selectedAcademicYear)}`),
            fetchWithAuth(`${API_BASE_URL}/timetable/teacher-assignments?class_id=${selectedClassId}&section=${selectedSection}`),
          ]);
          const ttData = await ttRes.json();
          const asData = await asRes.json();

          if (!ttRes.ok) throw new Error(ttData?.error || 'Failed to load timetable');

          setTimetable(ttData);
          setAssignments(Array.isArray(asData.assignments) ? asData.assignments : []);
        } catch (err) {
          // If it's a 401, fetchWithAuth already triggered a redirect.
          // Only show alert if it's an actual data error.
          if (err.message !== 'Unauthorized') {
            showAlert(err.message, 'error', 'Load Failed');
          }
        } finally {
          setLoading(false);
        }
      })();
    } else {
      if (!selectedTeacher) {
        setTimetable(null);
        return;
      }
      (async () => {
        setLoading(true);
        try {
          const res = await fetchWithAuth(`${API_BASE_URL}/timetable/teacher?teacher_id=${selectedTeacher}&academic_year=${DEFAULT_YEAR}`);
          const data = await res.json();

          if (!res.ok) throw new Error(data?.error || 'Failed to load teacher');

          const days = [1, 2, 3, 4, 5, 6].map(dow => ({
            day_of_week: dow,
            day_name: DAYS[dow - 1],
            slots: (data.slots || []).filter(s => s.day_of_week === dow).map(s => ({
              period_no: s.period_no,
              subject_name: s.subject_name,
              activity_type: s.activity_type,
              teacher_id: data.teacher_id,
              teacher_name: null,
              class_name: s.class_name,
              section: s.section
            }))
          }));
          setTimetable({ academic_year: data.academic_year, periods: data.periods, days });
        } catch (err) {
          if (err.message !== 'Unauthorized') {
            showAlert(err.message || 'Could not load this teacher timetable.', 'error', 'Load Failed');
          }
        } finally {
          setLoading(false);
        }
      })();
    }
  }, [viewMode, selectedClass, selectedSection, selectedTeacher, selectedClassId, selectedAcademicYear]);

  const handleGridChange = (newTimetable) => {
    setTimetable(newTimetable);
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    if (!timetable) return;
    // Teacher view is read-only, and this used to return in silence: the
    // button appeared to do nothing at all. Say why.
    if (viewMode !== 'class') {
      showAlert(
        'A timetable is edited by class. Switch to class view to make changes.',
        'info',
        'Read-only view'
      );
      return;
    }
    const unresolvedSlots = timetable.days.flatMap((day) => day.slots)
      .filter((slot) => slot.import_issue || slot.subject_warning);
    if (unresolvedSlots.length > 0) {
      showAlert(
        'Resolve the flagged teacher assignments and subject names in the grid before saving.',
        'warning',
        'Review Required'
      );
      return;
    }

    // A slot with a subject but no teacher is skipped by the loop below, and
    // was skipped silently: the admin entered it, pressed Save, saw "Saved
    // N slots", and the cell was gone on the next load. Refuse instead, the
    // same way an unresolved import issue is refused above.
    const missingTeacher = timetable.days.flatMap((day) =>
      day.slots.filter((slot) => slot.subject_name && !slot.teacher_id));
    if (missingTeacher.length > 0) {
      showAlert(
        `${missingTeacher.length} slot${missingTeacher.length === 1 ? '' : 's'} `
        + `${missingTeacher.length === 1 ? 'has' : 'have'} a subject but no teacher. `
        + 'Pick a teacher, or remove the slot, before saving.',
        'warning',
        'Review Required'
      );
      return;
    }

    const slots = [];
    for (const day of timetable.days) {
      for (const slot of day.slots) {
        if (slot.subject_name && slot.teacher_id) {
          slots.push({
            day_of_week: day.day_of_week,
            period_no: slot.period_no,
            subject_name: slot.subject_name,
            teacher_id: slot.teacher_id,
            activity_type: slot.activity_type || null,
          });
        }
      }
    }

    setSaving(true);
    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/timetable`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academic_year: timetable.academic_year,
          class_id: timetable.class_id,
          section: timetable.section,
          slots
        }),
      });
      const data = await response.json();
      if (response.ok) {
        setHasUnsavedChanges(false);
        showAlert(`Saved ${data.saved} slots successfully.`, 'success', 'Timetable Saved');
      } else if (response.status === 409) {
        showAlert('Teacher clash detected. Please check overlapping slots.', 'warning', 'Clash Detected');
      } else {
        showAlert(data.error || 'Failed to save.', 'error', 'Save Failed');
      }
    } catch (err) {
      if (err.message !== 'Unauthorized') {
        const clash = err.status === 409;
        showAlert(err.message || 'Could not save the timetable.', clash ? 'warning' : 'error', clash ? 'Teacher Period Clash' : 'Save Failed');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    if (!timetable) return;
    try {
      const XLSX = await import('xlsx');
      const rows = [['Period', ...DAYS]];
      for (const p of timetable.periods) {
        if (!p.is_teaching) continue;
        const row = [`${p.label} (${p.start_time})`];
        for (let i = 1; i <= 6; i++) {
          const day = timetable.days.find(d => d.day_of_week === i);
          const slot = day?.slots.find(s => s.period_no === p.period_no);
          if (slot) {
            const teacher = assignments.find(a => a.teacher_id === slot.teacher_id)?.teacher_name || slot.teacher_id;
            row.push(`${slot.subject_name} (${teacher})`);
          } else {
            row.push('');
          }
        }
        rows.push(row);
      }
      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Timetable');
      const className = formatClassName(selectedClass || 'Class');
      XLSX.writeFile(workbook, `Timetable_${className}_${selectedSection}.xlsx`);
    } catch (err) {
      showAlert('Export failed.', 'error');
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !timetable) return;
    e.target.value = '';

    try {
      const XLSX = await import('xlsx');
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

      if (rows.length < 2) return showAlert('Excel file is empty.', 'error');

      const newTimetable = {
        ...timetable,
        days: timetable.days.map((day) => ({ ...day, slots: [...day.slots] })),
      };
      for (let r = 1; r < rows.length; r++) {
        const row = rows[r];
        const periodLabel = row[0];
        const period = timetable.periods.find(p => periodLabel && periodLabel.includes(p.label));
        if (!period) continue;

        for (let c = 1; c <= 6; c++) {
          const cellValue = row[c];
          if (!cellValue) continue;
          const cellText = String(cellValue).trim();
          let subject = cellText;
          let inlineTeacher = '';
          let teacherId = '';
          let activityType = null;
          const inlineTeacherMatch = cellText.match(/^(.+?)\s*\(([^()]*)\)\s*$/);
          if (inlineTeacherMatch) {
            subject = inlineTeacherMatch[1].trim();
            inlineTeacher = inlineTeacherMatch[2].trim();
          }

          const canonicalSubject = (timetable.subjects || []).find(
            (knownSubject) => subjectKey(knownSubject) === subjectKey(subject)
          );
          if (canonicalSubject) subject = canonicalSubject;

          const activity = ACTIVITY_NAMES.has(subject.toUpperCase());
          const subjectWarning = !activity && !canonicalSubject
            ? `"${subject}" is not in this class's active subject list.`
            : null;
          let importIssue = null;

          if (activity) {
            activityType = subject.toLowerCase();
            teacherId = 'ACTIVITY';
          } else {
            const subjectAssignments = assignments.filter(
              (assignment) => subjectKey(assignment.subject_name) === subjectKey(subject)
            );
            const uniqueAssignments = Array.from(
              new Map(subjectAssignments.map((assignment) => [String(assignment.teacher_id), assignment])).values()
            );

            if (inlineTeacher) {
              const matches = uniqueAssignments.filter((assignment) =>
                teacherKey(assignment.teacher_id) === teacherKey(inlineTeacher)
                || teacherKey(assignment.teacher_name) === teacherKey(inlineTeacher)
                || teacherKey(assignment.teacher_code) === teacherKey(inlineTeacher)
              );
              if (matches.length === 1) {
                teacherId = String(matches[0].teacher_id);
              } else {
                importIssue = `Teacher "${inlineTeacher}" is not uniquely assigned to ${subject}.`;
              }
            } else if (uniqueAssignments.length === 1) {
              teacherId = String(uniqueAssignments[0].teacher_id);
            } else if (uniqueAssignments.length > 1) {
              importIssue = `More than one teacher is assigned to ${subject}; choose one.`;
            } else {
              importIssue = `No assigned teacher was found for ${subject}; choose a valid assignment.`;
            }
          }
          const dayIndex = newTimetable.days.findIndex(d => d.day_of_week === c);
          if (dayIndex !== -1) {
            const existingSlotIndex = newTimetable.days[dayIndex].slots.findIndex(s => s.period_no === period.period_no);
            const newSlot = {
              period_no: period.period_no,
              subject_name: subject,
              teacher_id: teacherId,
              activity_type: activityType,
              import_issue: importIssue,
              subject_warning: subjectWarning,
            };
            if (existingSlotIndex !== -1) newTimetable.days[dayIndex].slots[existingSlotIndex] = newSlot;
            else newTimetable.days[dayIndex].slots.push(newSlot);
          }
        }
      }
      setTimetable(newTimetable);
      setHasUnsavedChanges(true);
      const flaggedCount = newTimetable.days.flatMap((day) => day.slots)
        .filter((slot) => slot.import_issue || slot.subject_warning).length;
      showAlert(
        flaggedCount
          ? `Imported with ${flaggedCount} flagged cell(s). Resolve the highlighted subjects and teachers before saving.`
          : 'Imported! Review the grid and click Save.',
        flaggedCount ? 'warning' : 'success',
        flaggedCount ? 'Review Imported Timetable' : 'Import Successful'
      );
    } catch (err) {
      showAlert(err.message || 'Import failed.', 'error');
    }
  };

  const handlePeriodChange = async (action, data) => {
    try {
      if (action === 'add') {
        await fetchWithAuth(`${API_BASE_URL}/timetable/periods`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            academic_year: selectedAcademicYear,
            period_label: data.label,
            start_time: data.start_time,
            end_time: data.end_time
          }),
        });
      } else if (action === 'delete') {
        await fetchWithAuth(`${API_BASE_URL}/timetable/periods?period_id=${encodeURIComponent(data.periodId)}`, { method: 'DELETE' });
      }

      if (selectedClassId && selectedSection) {
        const refreshRes = await fetchWithAuth(`${API_BASE_URL}/timetable?class_id=${selectedClassId}&section=${selectedSection}&academic_year=${encodeURIComponent(selectedAcademicYear)}`);
        setTimetable(await refreshRes.json());
        setHasUnsavedChanges(false);
      }
      showAlert(`Period ${action === 'add' ? 'added' : 'deleted'} successfully.`, 'success', 'Success');
    } catch (err) {
      if (err.message !== 'Unauthorized') showAlert(err.message || 'Could not update the period.', 'error', 'Period Update Failed');
    }
  };

  const openBulkAssignment = async () => {
    try {
      const classItems = classRows
        .filter((row) => row.class_id && row.class_name && row.section_name)
        .map((row) => ({
          class_id: Number(row.class_id),
          class_name: formatClassName(row.class_name),
          section: row.section_name,
        }));
      const subjectResponse = await fetchWithAuth(`${API_BASE_URL}/subjects`);
      const subjectRows = await subjectResponse.json();
      setBulkClassSections(classItems);
      setBulkSubjects(Array.isArray(subjectRows) ? subjectRows.filter((row) => row.subject_name) : []);
      setBulkModalOpen(true);
    } catch (err) {
      if (err.message !== 'Unauthorized') showAlert(err.message || 'Could not load bulk assignment options.', 'error');
    }
  };

  const handleBulkAssignment = async (payload) => {
    setBulkSaving(true);
    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/teacher-class-map`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      setBulkModalOpen(false);

      if (selectedClassId && selectedSection && payload.assignments.some(
        (item) => String(item.class_id) === String(selectedClassId) && item.section === selectedSection
      )) {
        try {
          const assignmentsResponse = await fetchWithAuth(
            `${API_BASE_URL}/timetable/teacher-assignments?class_id=${selectedClassId}&section=${selectedSection}`
          );
          const assignmentData = await assignmentsResponse.json();
          setAssignments(assignmentData.assignments || []);
        } catch (refreshError) {
          showAlert(
            `Assignments were saved, but the selected class list could not be refreshed: ${refreshError.message}`,
            'warning',
            'Assignments Saved'
          );
          return;
        }
      }

      showAlert(
        `Created ${result.created} assignment(s), reactivated ${result.reactivated}, and left ${result.skipped} existing assignment(s) unchanged.`,
        'success',
        'Bulk Assignment Complete'
      );
    } catch (err) {
      if (err.message !== 'Unauthorized') showAlert(err.message || 'Could not save bulk teacher assignments.', 'error', 'Assignment Failed');
    } finally {
      setBulkSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-6">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2">Timetable</h1>
          <p className="text-white/60 text-sm sm:text-base">Manage class schedules and view individual teacher assignments.</p>
          <button type="button" onClick={openBulkAssignment} className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            Bulk Assign Teacher
          </button>
        </div>

        <div className="flex gap-2 mb-6 p-1 bg-white/5 rounded-xl w-full sm:w-64 border border-white/10">
          <button onClick={() => { setViewMode('class'); setSelectedTeacher(''); }} className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold rounded-lg transition ${viewMode === 'class' ? 'bg-blue-600 text-white' : 'text-white/60 hover:text-white'}`}><BookOpen size={16} /> By Class</button>
          <button onClick={() => { setViewMode('teacher'); setSelectedClass(''); setSelectedSection(''); }} className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold rounded-lg transition ${viewMode === 'teacher' ? 'bg-blue-600 text-white' : 'text-white/60 hover:text-white'}`}><User size={16} /> By Teacher</button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          {viewMode === 'class' ? (
            <>
              <select value={selectedClass} onChange={(e) => { setSelectedClass(e.target.value); setSelectedSection(''); }} className="px-4 py-2.5 bg-white/10 border border-white/20 rounded-xl text-white text-sm focus:outline-none focus:border-white/40">
                <option value="" style={{ color: '#111827' }}>Select Class</option>
                {classNames.map((className) => <option key={className} value={className} style={{ color: '#111827' }}>{formatClassName(className)}</option>)}
              </select>
              <select value={selectedSection} onChange={(e) => setSelectedSection(e.target.value)} disabled={!selectedClass || availableSections.length === 0} className="px-4 py-2.5 bg-white/10 border border-white/20 rounded-xl text-white text-sm focus:outline-none focus:border-white/40 disabled:opacity-40">
                <option value="" style={{ color: '#111827' }}>{!selectedClass ? 'Select class first' : availableSections.length === 0 ? 'No sections' : 'Select Section'}</option>
                {availableSections.map((s) => <option key={s} value={s} style={{ color: '#111827' }}>{s}</option>)}
              </select>

              {selectedClass && selectedSection && (
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  {hasUnsavedChanges && <span className="text-xs text-yellow-400 flex items-center gap-1"><AlertCircle size={14} /> Unsaved</span>}
                  <button onClick={handleExport} className="px-4 py-2.5 bg-white/10 text-white rounded-xl font-semibold flex items-center gap-2 hover:bg-white/20 transition"><Download size={16} /> Export</button>
                  <label className="px-4 py-2.5 bg-white/10 text-white rounded-xl font-semibold flex items-center gap-2 hover:bg-white/20 transition cursor-pointer"><Upload size={16} /> Import<input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleImport} /></label>
                  <button onClick={handleSave} disabled={saving || !hasUnsavedChanges} className="px-5 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-semibold flex items-center gap-2 hover:shadow-lg transition disabled:opacity-50"><Save size={16} /> {saving ? 'Saving…' : 'Save Timetable'}</button>
                </div>
              )}
            </>
          ) : (
            <select value={selectedTeacher} onChange={(e) => setSelectedTeacher(e.target.value)} className="px-4 py-2.5 bg-white/10 border border-white/20 rounded-xl text-white text-sm focus:outline-none focus:border-white/40 w-full sm:w-96">
              <option value="" style={{ color: '#111827' }}>Select Teacher to view their timetable</option>
              {teachers.map((t) => <option key={t.teacher_id ?? t.id} value={t.teacher_id ?? t.id} style={{ color: '#111827' }}>{t.name} ({t.teacher_code || t.id})</option>)}
            </select>
          )}
        </div>

        {((viewMode === 'class' && (!selectedClass || !selectedSection)) || (viewMode === 'teacher' && !selectedTeacher)) ? (
          <div className="bg-white/5 border border-white/10 rounded-2xl p-12 text-center text-white/50">{viewMode === 'class' ? 'Select a class and section to begin.' : 'Select a teacher to view their schedule.'}</div>
        ) : loading ? (
          <div className="bg-white/5 border border-white/10 rounded-2xl p-12 text-center text-white/50 flex items-center justify-center gap-3"><RefreshCw className="animate-spin" size={20} /> Loading timetable…</div>
        ) : timetable ? (
          <>
            {/*
              Editing a cell changes the grid in memory only — the whole
              timetable is written in one request, because the clash checks
              run across every slot at once and a per-slot save would reject
              the first half of any rearrangement.
              That is right, but nothing said so: the dialog's button read
              "Save Slot", and the only hint afterwards was a small "Unsaved"
              chip in a crowded toolbar. Admins reasonably believed the change
              was stored. This says it plainly, above the grid they are
              looking at.
            */}
            {hasUnsavedChanges && (
              <div className="mb-4 flex items-start gap-3 rounded-2xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-200">
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <span>
                  <strong className="font-semibold">Not saved yet.</strong>{' '}
                  Your changes are only on this screen. Click{' '}
                  <strong className="font-semibold">Save Timetable</strong> to apply
                  them for everyone — leaving the page will discard them.
                </span>
              </div>
            )}
            <TimetableGrid timetable={timetable} assignments={assignments} onGridChange={handleGridChange} isReadOnly={viewMode === 'teacher'} onPeriodChange={handlePeriodChange} />
          </>
        ) : null}
      </div>

      <AlertModal isOpen={alertState.isOpen} title={alertState.title} message={alertState.message} variant={alertState.variant} onClose={closeAlert} />
      {bulkModalOpen && (
        <BulkTeacherAssignmentModal
          teachers={teachers.filter((teacher) => teacher.is_active !== false && teacher.status !== 'Inactive')}
          subjects={bulkSubjects}
          classSections={bulkClassSections}
          saving={bulkSaving}
          onSave={handleBulkAssignment}
          onClose={() => setBulkModalOpen(false)}
        />
      )}
    </div>
  );
}