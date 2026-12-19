
'use client';

import { useState, useEffect } from 'react';
import {
  Save,
  AlertCircle,
  RefreshCw,
  BookOpen,
  User,
  Download,
  Upload,
} from 'lucide-react';

import TimetableGrid from './TimetableGrid';
import AlertModal from './AlertModal';
import { formatClassName } from '../lib/format-class-name';
import { fetchApi } from '../lib/fetchApi';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || '/admin/api';
const DEFAULT_YEAR = '2026-27';

const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export default function TimetablePageContent() {
  const [viewMode, setViewMode] = useState('class');

  const [classes, setClasses] = useState([]);
  const [sectionsByClass, setSectionsByClass] = useState({});
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSection, setSelectedSection] = useState('');

  const [teachers, setTeachers] = useState([]);
  const [selectedTeacher, setSelectedTeacher] = useState('');

  const [timetable, setTimetable] = useState(null);
  const [assignments, setAssignments] = useState([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [importPreview, setImportPreview] = useState([]);
  const [importErrors, setImportErrors] = useState([]);
  const [isImportPreviewOpen, setIsImportPreviewOpen] = useState(false);

  const [alertState, setAlertState] = useState({
    isOpen: false,
    title: '',
    message: '',
    variant: 'info',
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
      variant: 'info',
    });
  };

  // Load classes and teachers
  useEffect(() => {
    let cancelled = false;

    const loadInitialData = async () => {
      try {
        const [classResponse, teacherResponse] = await Promise.all([
          fetchApi(`${API_BASE_URL}/classes`),
          fetchApi(`${API_BASE_URL}/teachers`),
        ]);

        const [classData, teacherData] = await Promise.all([
          classResponse.json(),
          teacherResponse.json(),
        ]);

        if (!classResponse.ok) {
          throw new Error(classData?.error || 'Failed to load classes');
        }

        if (!teacherResponse.ok) {
          throw new Error(teacherData?.error || 'Failed to load teachers');
        }

        if (cancelled) return;

        setClasses(Array.isArray(classData) ? classData : []);
        setTeachers(Array.isArray(teacherData) ? teacherData : []);
      } catch (error) {
        if (!cancelled) {
          showAlert(error.message || 'Unable to load initial data.');
        }
      }
    };

    loadInitialData();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load sections when class changes
  useEffect(() => {
    if (!selectedClass || viewMode !== 'class') return;

    let cancelled = false;

    const loadSections = async () => {
      setSelectedSection('');
      setTimetable(null);
      setAssignments([]);
      setHasUnsavedChanges(false);

      try {
        const response = await fetchApi(
          `${API_BASE_URL}/sections?class_id=${encodeURIComponent(selectedClass)}`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data?.error || 'Failed to load sections');
        }

        if (!cancelled) {
          setSectionsByClass((previous) => ({
            ...previous,
            [selectedClass]: Array.isArray(data.sections)
              ? data.sections
              : [],
          }));
        }
      } catch (error) {
        if (!cancelled) {
          showAlert(error.message || 'Unable to load sections.');
        }
      }
    };

    loadSections();

    return () => {
      cancelled = true;
    };
  }, [selectedClass, viewMode]);

  // Load class timetable and teacher assignments
  useEffect(() => {
    if (viewMode !== 'class') return;

    if (!selectedClass || !selectedSection) {
      setTimetable(null);
      setAssignments([]);
      return;
    }

    let cancelled = false;

    const loadClassTimetable = async () => {
      setLoading(true);
      setHasUnsavedChanges(false);

      try {
        const query =
          `class_id=${encodeURIComponent(selectedClass)}` +
          `&section=${encodeURIComponent(selectedSection)}` +
          `&academic_year=${encodeURIComponent(DEFAULT_YEAR)}`;

        const [timetableResponse, assignmentResponse] =
          await Promise.all([
            fetchApi(`${API_BASE_URL}/timetable?${query}`),
            fetchApi(
              `${API_BASE_URL}/timetable/teacher-assignments?${query}`
            ),
          ]);

        const [timetableData, assignmentData] = await Promise.all([
          timetableResponse.json(),
          assignmentResponse.json(),
        ]);

        if (!timetableResponse.ok) {
          throw new Error(
            timetableData?.error || 'Failed to load timetable'
          );
        }

        if (!assignmentResponse.ok) {
          throw new Error(
            assignmentData?.error || 'Failed to load teacher assignments'
          );
        }

        if (cancelled) return;

        setTimetable(timetableData);
        setAssignments(
          Array.isArray(assignmentData.assignments)
            ? assignmentData.assignments
            : []
        );
      } catch (error) {
        if (!cancelled) {
          showAlert(
            error.message || 'Unable to load timetable.',
            'error',
            'Load Failed'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadClassTimetable();

    return () => {
      cancelled = true;
    };
  }, [viewMode, selectedClass, selectedSection]);

  // Load selected teacher timetable
  useEffect(() => {
    if (viewMode !== 'teacher' || !selectedTeacher) {
      if (viewMode === 'teacher') setTimetable(null);
      return;
    }

    let cancelled = false;

    const loadTeacherTimetable = async () => {
      setLoading(true);

      try {
        const response = await fetchApi(
          `${API_BASE_URL}/timetable/teacher?teacher_id=${encodeURIComponent(selectedTeacher)}&academic_year=${encodeURIComponent(DEFAULT_YEAR)}`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data?.error || 'Failed to load teacher timetable'
          );
        }

        const days = [1, 2, 3, 4, 5, 6].map((dayNumber) => ({
          day_of_week: dayNumber,
          day_name: DAYS[dayNumber - 1],
          slots: (data.slots || [])
            .filter((slot) => Number(slot.day_of_week) === dayNumber)
            .map((slot) => ({
              period_no: slot.period_no,
              subject_name: slot.subject_name,
              activity_type: slot.activity_type,
              teacher_id: selectedTeacher,
              teacher_name: null,
              class_name: slot.class_name,
              section: slot.section,
            })),
        }));

        if (!cancelled) {
          setTimetable({
            academic_year: data.academic_year || DEFAULT_YEAR,
            periods: (data.periods || []).map((period) => ({
  ...period,
  label: period.period_label || `Period ${period.period_no}`,
})),
            days,
          });
        }
      } catch (error) {
        if (!cancelled) {
          showAlert(
            error.message || 'Unable to load teacher timetable.',
            'error',
            'Load Failed'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadTeacherTimetable();

    return () => {
      cancelled = true;
    };
  }, [viewMode, selectedTeacher]);

  const handleGridChange = (newTimetable) => {
    setTimetable(newTimetable);
    setHasUnsavedChanges(true);
  };

  // Save timetable
  const handleSave = async () => {
    if (!timetable || viewMode !== 'class') return;

    const slots = [];

    for (const day of timetable.days || []) {
      for (const slot of day.slots || []) {
        if (!slot.subject_name || !slot.teacher_id) continue;

        slots.push({
          day_of_week: Number(day.day_of_week),
          period_no: Number(slot.period_no),
          subject_name: slot.subject_name,
          teacher_id: slot.teacher_id,
          activity_type: slot.activity_type || null,
        });
      }
    }

    setSaving(true);

    try {
      const response = await fetchApi(
        `${API_BASE_URL}/timetable`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            class_id: timetable.class_id,
            section: timetable.section,
            academic_year: timetable.academic_year || DEFAULT_YEAR,
            slots,
          }),
        }
      );

      const data = await response.json();

     if (response.ok) {
  // Reload timetable to get the latest teacher names from DB.
  const query =
    `class_id=${encodeURIComponent(selectedClass)}` +
    `&section=${encodeURIComponent(selectedSection)}`;

  const refreshResponse = await fetchApi(
    `${API_BASE_URL}/timetable?${query}`
  );

  const refreshedData = await refreshResponse.json();

  if (!refreshResponse.ok) {
    throw new Error(
      refreshedData?.error || 'Timetable saved, but refresh failed.'
    );
  }

  setTimetable(refreshedData);
  setHasUnsavedChanges(false);

  showAlert(
    `Saved ${data.saved ?? slots.length} timetable slots successfully.`,
    'success',
    'Timetable Saved'
  );
}else if (response.status === 409) {
        showAlert(
          Array.isArray(data.conflicts)
            ? data.conflicts.map((c) => c.message || c.error || c).join('\n')
            : data.error || 'Teacher clash detected.',
          'warning',
          'Clash Detected'
        );
      } else {
        showAlert(
          data?.error || 'Failed to save timetable.',
          'error',
          'Save Failed'
        );
      }
    } catch (error) {
      showAlert(
        error.message || 'Network error while saving timetable.'
      );
    } finally {
      setSaving(false);
    }
  };

  // Export currently selected class and section
  const handleExport = async () => {
    if (!timetable) return;

    try {
      const XLSX = await import('xlsx');
      const rows = [['Period', ...DAYS]];

      for (const period of timetable.periods || []) {
        if (!period.is_teaching) continue;

        const row = [
          `${period.label || period.period_label || period.period_no} (${period.start_time || ''})`,
        ];

        for (let dayNumber = 1; dayNumber <= 6; dayNumber++) {
          const day = timetable.days?.find(
            (item) => Number(item.day_of_week) === dayNumber
          );

          const slot = day?.slots?.find(
            (item) => Number(item.period_no) === Number(period.period_no)
          );

          if (slot) {
            const teacher =
              assignments.find(
                (item) => String(item.teacher_id) === String(slot.teacher_id)
              )?.teacher_name || slot.teacher_id;
row.push(slot.subject_name);
          } else {
            row.push('');
          }
        }

        rows.push(row);
      }

      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(workbook, worksheet, 'Timetable');

      const className =
        classes.find(
          (item) => String(item.class_id) === String(selectedClass)
        )?.class_name || selectedClass;

      XLSX.writeFile(
        workbook,
        `Timetable_${className}_${selectedSection}.xlsx`
      );
    } catch (error) {
      showAlert('Excel export failed.', 'error', 'Export Failed');
    }
  };

  // Import selected Class + Section Excel.
  // Excel contains Subject names only. Teacher is resolved from assignments.
  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file || !timetable) return;

    event.target.value = '';

    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer());
      const sheet = workbook.Sheets[workbook.SheetNames[0]];

      if (!sheet) {
        showAlert('Excel worksheet not found.');
        return;
      }

      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

      if (rows.length < 2) {
        showAlert('Excel file is empty.');
        return;
      }

      const normalize = (value) =>
        String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

      const preview = [];
      const errors = [];
      const seenSlots = new Set();

      for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) {
        const row = rows[rowIndex];
        const periodLabel = String(row?.[0] ?? '').trim();

        if (!periodLabel) continue;

        const period = (timetable.periods || []).find((item) => {
          const label = String(
            item.label || item.period_label || item.period_no || ''
          ).trim();

          return (
            label &&
            (normalize(periodLabel) === normalize(label) ||
              normalize(periodLabel).startsWith(`${normalize(label)} (`))
          );
        });

        if (!period) {
          errors.push(`Row ${rowIndex + 1}: Period "${periodLabel}" not found.`);
          continue;
        }

        // Skip break / lunch / non-teaching periods.
      for (let dayNumber = 1; dayNumber <= 6; dayNumber++) {
  const subjectName = String(row?.[dayNumber] ?? '').trim();
  if (!subjectName) continue;

  const slotKey = `${dayNumber}-${Number(period.period_no)}`;

  if (seenSlots.has(slotKey)) {
    errors.push(
      `Row ${rowIndex + 1}: Duplicate entry for ${DAYS[dayNumber - 1]}, ${periodLabel}.`
    );
    continue;
  }

  seenSlots.add(slotKey);

          const normalizedSubject = normalize(subjectName).toUpperCase();

          const activity = ['GAMES', 'LIBRARY', 'LAB'].find(
            (name) => normalize(name).toUpperCase() === normalizedSubject
          );

          const baseItem = {
            rowNumber: rowIndex + 1,
            dayNumber,
            dayName: DAYS[dayNumber - 1],
            periodNo: Number(period.period_no),
            periodLabel:
              period.label || period.period_label || String(period.period_no),
            subjectName,
          };

          const subjectMappings = assignments.filter((item) => {
            const sameSubject =
              normalize(item.subject_name).toUpperCase() === normalizedSubject;

            const sameClass =
              item.class_id == null ||
              String(item.class_id) === String(selectedClass);

            const assignmentSection = item.section ?? item.section_name;
            const sameSection =
              assignmentSection == null ||
              normalize(assignmentSection) === normalize(selectedSection);

            return sameSubject && sameClass && sameSection;
          });
if (activity === 'LAB' ||
              (['GAMES', 'LIBRARY'].includes(normalizedSubject) &&
               subjectMappings.length === 0)) {
            preview.push({
              ...baseItem,
              subjectName: activity,
              teacherId: 'ACTIVITY',
              teacherName: 'Not required',
              activityType: normalizedSubject.toLowerCase(),
              teacherOptions: [],
              mappingStatus: 'activity',
              error: '',
            });
            continue;
          }
          if (subjectMappings.length === 1) {
            const assignment = subjectMappings[0];

            preview.push({
              ...baseItem,
              teacherId: assignment.teacher_id,
              teacherName:
                assignment.teacher_name ||
                assignment.full_name ||
                assignment.teacher_id,
              teacherOptions: subjectMappings,
              activityType: null,
              mappingStatus: 'auto',
              error: '',
            });
          } else if (subjectMappings.length > 1) {
            preview.push({
              ...baseItem,
              teacherId: '',
              teacherName: '',
              teacherOptions: subjectMappings,
              activityType: null,
              mappingStatus: 'choose',
              error: 'Choose a teacher.',
            });
          } else {
            preview.push({
              ...baseItem,
              teacherId: '',
              teacherName: '',
              teacherOptions: [],
              activityType: null,
              mappingStatus: 'unassigned',
              error: 'No teacher assigned.',
            });
          }
        }
      }

      if (preview.length === 0 && errors.length === 0) {
        showAlert('No teaching-period subject entries were found in the Excel file.');
        return;
      }

      setImportPreview(preview);
      setImportErrors(errors);
      setIsImportPreviewOpen(true);
    } catch (error) {
      showAlert(
        error.message || 'Excel import failed.',
        'error',
        'Import Failed'
      );
    }
  };

  const handlePreviewTeacherChange = (previewIndex, teacherId) => {
    setImportPreview((previous) =>
      previous.map((item, index) => {
        if (index !== previewIndex) return item;

        const selected = item.teacherOptions.find(
          (option) => String(option.teacher_id) === String(teacherId)
        );

        return {
          ...item,
          teacherId: selected?.teacher_id || '',
          teacherName:
            selected?.teacher_name ||
            selected?.full_name ||
            selected?.teacher_id ||
            '',
          mappingStatus: selected ? 'selected' : 'choose',
          error: selected ? '' : 'Choose a teacher.',
        };
      })
    );
  };

  // Confirm import after validation
  const handleConfirmImport = () => {
    const unresolved = importPreview.filter(
      (item) => !item.activityType && !item.teacherId
    );

    if (importErrors.length > 0 || unresolved.length > 0) {
      showAlert(
        [
          ...importErrors,
          ...unresolved.map(
            (item) =>
              `Row ${item.rowNumber}, ${item.dayName}: select a teacher for ${item.subjectName}.`
          ),
        ].join('\n'),
        'warning',
        'Import Validation'
      );

      return;
    }

    const newTimetable = {
      ...timetable,
      days: (timetable.days || []).map((day) => ({
        ...day,
        slots: [...(day.slots || [])],
      })),
    };

    for (const item of importPreview) {
      const day = newTimetable.days.find(
        (entry) =>
          Number(entry.day_of_week) === Number(item.dayNumber)
      );

      if (!day) continue;

      const newSlot = {
        period_no: item.periodNo,
        subject_name: item.subjectName,
        teacher_id: item.teacherId,
        activity_type: item.activityType || null,
      };

      const existingIndex = day.slots.findIndex(
        (slot) =>
          Number(slot.period_no) === Number(item.periodNo)
      );

      if (existingIndex >= 0) {
        day.slots[existingIndex] = newSlot;
      } else {
        day.slots.push(newSlot);
      }
    }

    setTimetable(newTimetable);
    setHasUnsavedChanges(true);
    setIsImportPreviewOpen(false);
    setImportPreview([]);
    setImportErrors([]);

    showAlert(
      'Excel data added to the timetable. Review it and click Save Timetable.',
      'success',
      'Import Ready'
    );
  };

  // Add or delete timetable period
  const handlePeriodChange = async (action, data) => {
    try {
      if (action === 'add') {
        const response = await fetchApi(
          `${API_BASE_URL}/timetable/periods`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
           body: JSON.stringify({
  academic_year: DEFAULT_YEAR,
  schedule_type: "full",
  period_label: data.label.trim(),
  start_time: data.start_time,
  end_time: data.end_time,
}),
          }
        );

        const result = await response.json();

        if (!response.ok) {
          return showAlert(
            result?.error || 'Failed to add period.'
          );
        }
      } else if (action === 'delete') {
        const response = await fetchApi(
          `${API_BASE_URL}/timetable/periods?period_id=${encodeURIComponent(data.periodId)}`,
          {
            method: 'DELETE',
          }
        );

        const result = await response.json();

        if (!response.ok) {
          return showAlert(
            result?.error || 'Failed to delete period.'
          );
        }
      }

      if (selectedClass && selectedSection) {
        const query =
          `class_id=${encodeURIComponent(selectedClass)}` +
          `&section=${encodeURIComponent(selectedSection)}` +
          `&academic_year=${encodeURIComponent(DEFAULT_YEAR)}`;

        const refreshResponse = await fetchApi(
          `${API_BASE_URL}/timetable?${query}`
        );

        const refreshedData = await refreshResponse.json();

        if (!refreshResponse.ok) {
          throw new Error(
            refreshedData?.error || 'Failed to refresh timetable.'
          );
        }

        setTimetable(refreshedData);
      }

      showAlert(
        `Period ${action === 'add' ? 'added' : 'deleted'} successfully.`,
        'success',
        'Success'
      );
    } catch (error) {
      showAlert(
        error.message || 'Unable to update period.'
      );
    }
  };

  const availableSections = sectionsByClass[selectedClass] || [];


  const autoMappedCount = importPreview.filter(
    (item) => item.mappingStatus === 'auto'
  ).length;

  const selectedTeacherCount = importPreview.filter(
    (item) => item.mappingStatus === 'selected'
  ).length;

  const chooseTeacherCount = importPreview.filter(
    (item) => item.mappingStatus === 'choose'
  ).length;

  const notAssignedCount = importPreview.filter(
    (item) => item.mappingStatus === 'unassigned'
  ).length;


  const readyCount = importPreview.filter(
    (item) => item.activityType || item.teacherId
  ).length;


  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-6">
      <div className="mx-auto max-w-7xl">

        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <h1 className="mb-2 text-2xl font-bold text-white sm:text-3xl">
            Timetable
          </h1>
          <p className="text-sm text-white/60 sm:text-base">
            Manage class schedules and view individual teacher assignments.
          </p>
        </div>

        {/* View Mode */}
        <div className="mb-6 flex w-full gap-2 rounded-xl border border-white/10 bg-white/5 p-1 sm:w-64">
          <button
            type="button"
         onClick={() => {
  setViewMode('class');
  setSelectedTeacher('');
  setAssignments([]);
}}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
              viewMode === 'class'
                ? 'bg-blue-600 text-white'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <BookOpen size={16} />
            By Class
          </button>

          <button
            type="button"
       onClick={() => {
  setViewMode('teacher');
  setSelectedClass('');
  setSelectedSection('');
  setAssignments([]);
}}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
              viewMode === 'teacher'
                ? 'bg-blue-600 text-white'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <User size={16} />
            By Teacher
          </button>
        </div>

        {/* Selection and Actions */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          {viewMode === 'class' ? (
            <>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white focus:border-white/40 focus:outline-none"
              >
                <option value="" style={{ color: '#111827' }}>
                  Select Class
                </option>
                {classes.map((c) => (
                  <option
                    key={c.class_id}
                    value={c.class_id}
                    style={{ color: '#111827' }}
                  >
                    {formatClassName(c.class_name)}
                  </option>
                ))}
              </select>

              <select
                value={selectedSection}
                onChange={(e) => setSelectedSection(e.target.value)}
                disabled={!selectedClass || availableSections.length === 0}
                className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white focus:border-white/40 focus:outline-none disabled:opacity-40"
              >
                <option value="" style={{ color: '#111827' }}>
                  {!selectedClass
                    ? 'Select class first'
                    : availableSections.length === 0
                      ? 'No sections'
                      : 'Select Section'}
                </option>

                {availableSections.map((section) => (
                  <option
                    key={section}
                    value={section}
                    style={{ color: '#111827' }}
                  >
                    {section}
                  </option>
                ))}
              </select>

              {selectedClass && selectedSection && (
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {hasUnsavedChanges && (
                    <span className="flex items-center gap-1 text-xs text-yellow-400">
                      <AlertCircle size={14} />
                      Unsaved
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={handleExport}
                    className="flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 font-semibold text-white transition hover:bg-white/20"
                  >
                   <Upload size={16} />
                    Export
                  </button>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 font-semibold text-white transition hover:bg-white/20">
                   <Download size={16} />
                    Import
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      className="hidden"
                      disabled={loading}
                      onChange={handleImport}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || !hasUnsavedChanges}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 px-5 py-2.5 font-semibold text-white transition hover:shadow-lg disabled:opacity-50"
                  >
                    <Save size={16} />
                    {saving ? 'Savingâ€¦' : 'Save Current Timetable'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <select
              value={selectedTeacher}
              onChange={(e) => setSelectedTeacher(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white focus:border-white/40 focus:outline-none sm:w-96"
            >
              <option value="" style={{ color: '#111827' }}>
                Select Teacher to view their timetable
              </option>

              {teachers.map((teacher) => (
                <option
                  key={teacher.teacher_id || teacher.id}
                  value={teacher.teacher_id || teacher.id}
                  style={{ color: '#111827' }}
                >
                 {teacher.full_name || teacher.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Timetable Content */}
        {(
          (viewMode === 'class' && (!selectedClass || !selectedSection)) ||
          (viewMode === 'teacher' && !selectedTeacher)
        ) ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-12 text-center text-white/50">
            {viewMode === 'class'
              ? 'Select a class and section to begin.'
              : 'Select a teacher to view their schedule.'}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-12 text-center text-white/50">
            <RefreshCw className="animate-spin" size={20} />
            Loading timetableâ€¦
          </div>
      ) : timetable?.period_validation ? (
  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-6 text-center">
    <h3 className="text-lg font-semibold text-amber-300">
      {timetable.period_validation.type === 'ACADEMIC_YEAR_MISMATCH'
        ? 'Academic Year Mismatch'
        : 'Periods Not Configured'}
    </h3>

    <p className="mt-2 text-sm text-amber-100">
      {timetable.period_validation.message}
    </p>
  </div>
) : timetable ? (
  <TimetableGrid
    timetable={timetable}
    assignments={assignments}
    onGridChange={handleGridChange}
    isReadOnly={viewMode === 'teacher'}
    onPeriodChange={handlePeriodChange}
  />
) : (
  <div className="rounded-2xl border border-white/10 bg-white/5 p-12 text-center text-white/50">
    No timetable data available.
  </div>
)}
      </div>

     
  {/* Excel Import Preview */}
  {isImportPreviewOpen && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-5">
      <div className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl">

        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-xl font-bold">Excel Import Preview</h2>
            <p className="mt-1 text-sm text-slate-400">
              Review subjects and teacher assignments before importing.
            </p>
            <p className="mt-2 text-sm font-medium text-blue-300">
              Class: {classes.find(
                (c) => String(c.class_id) === String(selectedClass)
              )?.class_name || selectedClass}
              {' '} | Section: {selectedSection}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsImportPreviewOpen(false)}
            className="rounded-lg px-3 py-1 text-2xl text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close preview"
          >
            Ã—
          </button>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-2 gap-3 border-b border-white/10 px-5 py-4 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="text-xs text-slate-400">Total Entries</p>
            <p className="mt-1 text-2xl font-bold">{importPreview.length}</p>
          </div>
          <div className="rounded-xl border border-green-500/20 bg-green-500/10 p-3">
            <p className="text-xs text-green-300">Auto Mapped</p>
            <p className="mt-1 text-2xl font-bold text-green-300">{autoMappedCount}</p>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3">
            <p className="text-xs text-amber-300">Choose Teacher</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">{chooseTeacherCount}</p>
          </div>
          <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 p-3">
            <p className="text-xs text-blue-300">Ready to Import</p>
            <p className="mt-1 text-2xl font-bold text-blue-300">{readyCount}</p>
          </div>
        </div>

        {/* Excel structural errors only */}
        {importErrors.length > 0 && (
          <div className="mx-5 mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-300">
              <AlertCircle size={16} />
              Excel Validation Errors
            </p>
            <ul className="max-h-24 list-inside list-disc space-y-1 overflow-y-auto text-xs text-red-200">
              {importErrors.map((error, index) => (
                <li key={index}>{error}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Timetable Grid */}
        <div className="min-h-0 flex-1 overflow-auto p-5">
          <div className="min-w-[950px] overflow-hidden rounded-xl border border-slate-700">
            <div className="grid grid-cols-[150px_repeat(6,minmax(130px,1fr))] bg-slate-800">
              <div className="border-b border-r border-slate-700 p-3 text-sm font-bold text-slate-300">
                Period
              </div>
              {DAYS.map((day) => (
                <div
                  key={day}
                  className="border-b border-r border-slate-700 p-3 text-center text-sm font-bold text-white"
                >
                  {day}
                </div>
              ))}
            </div>

            {(timetable?.periods || []).map((period) => {
              const periodNo = Number(period.period_no);
              const isTeaching = period.is_teaching !== false;
              const periodLabel =
                period.label || period.period_label || `Period ${periodNo}`;

              if (!isTeaching) {
                return (
                  <div
                    key={period.period_id || periodNo}
                    className="grid grid-cols-[150px_repeat(6,minmax(130px,1fr))] border-b border-slate-700 bg-slate-800/70"
                  >
                    <div className="p-3 text-xs font-semibold text-slate-300">
                      {periodLabel}
                    </div>
                    <div className="col-span-6 flex items-center justify-center gap-2 p-3 text-xs font-semibold tracking-wide text-slate-400">
                      {periodLabel.toLowerCase().includes('lunch')
                        ? 'ðŸ½ï¸ LUNCH BREAK'
                        : 'â˜• BREAK / NON-TEACHING'}
                      <span className="font-normal">
                        {period.start_time && period.end_time
                          ? `${period.start_time} â€“ ${period.end_time}`
                          : ''}
                      </span>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={period.period_id || periodNo}
                  className="grid grid-cols-[150px_repeat(6,minmax(130px,1fr))] border-b border-slate-700 last:border-b-0"
                >
                  <div className="border-r border-slate-700 bg-slate-800/60 p-3">
                    <p className="text-sm font-semibold text-white">{periodLabel}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {period.start_time || ''} {period.end_time ? `â€“ ${period.end_time}` : ''}
                    </p>
                  </div>

                  {DAYS.map((day, dayIndex) => {
                    const previewIndex = importPreview.findIndex(
                      (item) =>
                        item.dayNumber === dayIndex + 1 &&
                        Number(item.periodNo) === periodNo
                    );

                    const item = previewIndex >= 0
                      ? importPreview[previewIndex]
                      : null;

                    return (
                      <div
                        key={day}
                        className="min-h-[112px] border-r border-slate-700 bg-slate-900 p-2"
                      >
                        {!item ? (
                          <div className="flex h-full min-h-[90px] items-center justify-center text-xs text-slate-600">
                            â€”
                          </div>
                        ) : (
                          <div className="h-full rounded-lg border border-white/10 bg-white/5 p-2">
                            <p className="break-words text-sm font-semibold text-white">
                              {item.subjectName}
                            </p>

                            {item.activityType ? (
                              <p className="mt-2 text-xs text-slate-400">
                                Activity
                              </p>
                            ) : item.teacherOptions?.length > 1 ? (
                              <select
                                value={item.teacherId || ''}
                                onChange={(e) =>
                                  handlePreviewTeacherChange(previewIndex, e.target.value)
                                }
                                className="mt-2 w-full rounded-md border border-amber-500/40 bg-slate-800 px-2 py-2 text-xs text-white outline-none focus:border-blue-400"
                              >
                                <option value="">Choose Teacher</option>
                                {item.teacherOptions.map((teacher) => (
                                  <option
                                    key={teacher.teacher_id}
                                    value={teacher.teacher_id}
                                  >
                                    {teacher.teacher_name ||
                                      teacher.full_name ||
                                      teacher.teacher_id}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <p className="mt-2 break-words text-xs text-slate-300">
                                {item.teacherName || 'No teacher assigned'}
                              </p>
                            )}

                            <div className="mt-2">
                              {item.activityType || item.teacherId ? (
                                <span className="rounded-full bg-green-500/15 px-2 py-1 text-[10px] font-semibold text-green-300">
                                  {item.mappingStatus === 'auto' ? 'AUTO MAPPED' :
                                    item.mappingStatus === 'selected' ? 'SELECTED' :
                                    item.activityType ? 'ACTIVITY' : 'READY'}
                                </span>
                              ) : item.teacherOptions?.length > 1 ? (
                                <span className="rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-300">
                                  CHOOSE TEACHER
                                </span>
                              ) : (
                                <span className="rounded-full bg-red-500/15 px-2 py-1 text-[10px] font-semibold text-red-300">
                                  NOT ASSIGNED
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-3 border-t border-white/10 bg-slate-800/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-400">
            Resolve all teacher selections before confirming import.
          </p>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsImportPreviewOpen(false)}
              className="rounded-lg border border-white/20 px-5 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={
                importErrors.length > 0 ||
                importPreview.length === 0 ||
                importPreview.some(
                  (item) => !item.activityType && !item.teacherId
                )
              }
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Confirm Import
            </button>
          </div>
        </div>
      </div>
    </div>
  )}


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
