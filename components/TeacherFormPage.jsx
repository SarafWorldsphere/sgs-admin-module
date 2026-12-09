
'use client';

import { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Plus,
  X,
  Check,
  GraduationCap,
  ChevronDown,
  Save,
} from 'lucide-react';

import AlertModal from './AlertModal';
import {
  isValidName,
  isValidEmail,
  isGmailEmail,
  isValidPhone,
  normalizePhone,
} from '../lib/validators';
import { formatClassName } from '../lib/format-class-name';
import { fetchApi } from '../lib/fetchApi';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || '/admin/api';

const TeacherFormPage = ({
  mode = 'add',
  teacherId = '',
  onCancel,
  onSuccess,
}) => {
  // --------------------------------------------------
  // STATES
  // --------------------------------------------------

  const [availableClasses, setAvailableClasses] = useState([]);
  const [sectionsByClass, setSectionsByClass] = useState({});
  const [subjectsByClass, setSubjectsByClass] = useState({});

  const [assignments, setAssignments] = useState([]);
  const [primaryIndex, setPrimaryIndex] = useState(-1);

  const [openDropdown, setOpenDropdown] = useState(null);
  const [subjectSearch, setSubjectSearch] = useState({});

  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    teacher_id: '',
    full_name: '',
    email_id: '',
    phone: '',
    qualification: '',
    role: 'Teacher',
    is_active: true,
  });

  const [errors, setErrors] = useState({});

  const [alertState, setAlertState] = useState({
    isOpen: false,
    title: '',
    message: '',
    variant: 'error',
  });

  // --------------------------------------------------
  // ALERT
  // --------------------------------------------------

  const showAlert = (
    message,
    variant = 'error',
    title = 'Error'
  ) => {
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

  // --------------------------------------------------
  // API: LOAD CLASSES
  // --------------------------------------------------

  useEffect(() => {
    const loadClasses = async () => {
      try {
        const res = await fetchApi(
          `${API_BASE_URL}/classes`
        );

        if (!res.ok) {
          throw new Error('Failed to load classes');
        }

        const data = await res.json();

        setAvailableClasses(
          Array.isArray(data) ? data : []
        );
      } catch (err) {
        console.error('Error loading classes:', err);
        showAlert(
          'Could not load classes.',
          'error',
          'Load Failed'
        );
      }
    };

    loadClasses();
  }, []);

  // --------------------------------------------------
  // API: GENERATE TEACHER ID
  // --------------------------------------------------

  useEffect(() => {
    if (mode !== 'add') return;

    const generateTeacherId = async () => {
      try {
        const res = await fetchApi(
          `${API_BASE_URL}/generate-id?type=teacher`
        );

        const data = await res.json();

        if (data.id) {
          setFormData((prev) => ({
            ...prev,
            teacher_id: data.id,
          }));
        }
      } catch (err) {
        console.error('Error generating teacher ID:', err);
      }
    };

    generateTeacherId();
  }, [mode]);

  // --------------------------------------------------
  // API: FETCH SECTIONS
  // --------------------------------------------------

  const fetchSections = async (classId) => {
    if (!classId) return [];

    const key = String(classId);

    if (sectionsByClass[key]) {
      return sectionsByClass[key];
    }

    try {
      const res = await fetchApi(
        `${API_BASE_URL}/sections?class_id=${encodeURIComponent(key)}`
      );

      if (!res.ok) {
        throw new Error('Failed to load sections');
      }

      const data = await res.json();

      const sections = Array.isArray(data)
        ? data
        : Array.isArray(data.sections)
          ? data.sections
          : [];

      setSectionsByClass((prev) => ({
        ...prev,
        [key]: sections,
      }));

      return sections;
    } catch (err) {
      console.error('Error loading sections:', err);

      setSectionsByClass((prev) => ({
        ...prev,
        [key]: [],
      }));

      return [];
    }
  };

  // --------------------------------------------------
  // API: FETCH SUBJECTS FOR SELECTED CLASS
  // --------------------------------------------------

  const fetchSubjects = async (classId) => {
    if (!classId) return [];

    const key = String(classId);

    if (subjectsByClass[key]) {
      return subjectsByClass[key];
    }

    try {
      const res = await fetchApi(
        `${API_BASE_URL}/subjects?class_id=${encodeURIComponent(key)}`
      );

      if (!res.ok) {
        throw new Error('Failed to load subjects');
      }

      const data = await res.json();

      const subjects = Array.isArray(data)
        ? data
        : Array.isArray(data.subjects)
          ? data.subjects
          : [];

      setSubjectsByClass((prev) => ({
        ...prev,
        [key]: subjects,
      }));

      return subjects;
    } catch (err) {
      console.error('Error loading subjects:', err);

      setSubjectsByClass((prev) => ({
        ...prev,
        [key]: [],
      }));

      return [];
    }
  };

  // --------------------------------------------------
  // EDIT MODE: LOAD EXISTING TEACHER
  // --------------------------------------------------

  useEffect(() => {
    if (mode !== 'edit' || !teacherId) return;

    const loadTeacher = async () => {
      try {
        setLoading(true);

        const [teacherResponse, mapResponse] =
          await Promise.all([
            fetchApi(`${API_BASE_URL}/teachers`),
            fetchApi(
              `${API_BASE_URL}/teacher-class-map?teacher_id=${encodeURIComponent(teacherId)}`
            ),
          ]);

        if (!teacherResponse.ok || !mapResponse.ok) {
          throw new Error('Failed to load teacher information');
        }

        const teachers = await teacherResponse.json();
        const mapRows = await mapResponse.json();

        const teacher = Array.isArray(teachers)
          ? teachers.find(
              (t) =>
                String(t.teacher_id || t.id) ===
                String(teacherId)
            )
          : null;

        if (!teacher) {
          showAlert(
            `Teacher ${teacherId} not found.`,
            'error',
            'Not Found'
          );
          return;
        }

        setFormData({
          teacher_id: teacher.teacher_id || teacher.id || '',
          full_name: teacher.name || teacher.full_name || '',
          email_id: teacher.email || teacher.email_id || '',
          phone: teacher.contact || teacher.phone || '',
          qualification: teacher.qualification || '',
          role: teacher.role || 'Teacher',
          is_active:
            teacher.status === 'Active' ||
            teacher.is_active === true,
        });

        // Restore one assignment card for each class + section + subject row.
        const grouped = new Map();

        if (Array.isArray(mapRows)) {
          for (const row of mapRows) {
            const classId = String(row.class_id ?? '').trim();
            const section = String(row.section ?? '').trim();
            const subject = String(row.subject_name ?? '').trim();
            if (!classId || !section || !subject) continue;

            const key = `${classId}::${section}::${subject.toLowerCase()}`;
            if (!grouped.has(key)) {
              grouped.set(key, {
                class_id: classId,
                sections: [section],
                subjects: [subject],
                is_class_teacher: row.is_class_teacher === true,
              });
            } else if (row.is_class_teacher === true) {
              grouped.get(key).is_class_teacher = true;
            }
          }
        }

        // Legacy fallback for teachers without class-map rows.
        if (grouped.size === 0 && teacher.class_id) {
          const classId = String(teacher.class_id);
          const legacySections = [teacher.section_1, teacher.section_2].filter(Boolean);
          const legacySubjects = Array.isArray(teacher.subjects)
            ? teacher.subjects
            : typeof teacher.subjects === 'string'
              ? teacher.subjects.split(',').map((s) => s.trim()).filter(Boolean)
              : teacher.subject ? [teacher.subject] : [];

          for (const section of legacySections) {
            for (const subject of legacySubjects) {
              const key = `${classId}::${section}::${String(subject).toLowerCase()}`;
              grouped.set(key, {
                class_id: classId,
                sections: [section],
                subjects: [subject],
                is_class_teacher: teacher.is_class_teacher === true,
              });
            }
          }
        }

        const assignmentList = Array.from(grouped.values());

        setAssignments(assignmentList);

        // Identify primary class.
        let pIndex = -1;

        if (teacher.class_id) {
          pIndex = assignmentList.findIndex(
            (a) =>
              String(a.class_id) === String(teacher.class_id)
          );
        }

        if (pIndex < 0 && assignmentList.length > 0) {
          pIndex = 0;
        }

        setPrimaryIndex(pIndex);

        // Load dropdown data for existing classes.
        const classIds = [
          ...new Set(
            assignmentList.map((a) => String(a.class_id))
          ),
        ];

        await Promise.all(
          classIds.flatMap((id) => [
            fetchSections(id),
            fetchSubjects(id),
          ])
        );
      } catch (err) {
        console.error('Error loading teacher:', err);

        showAlert(
          'Could not load the teacher.',
          'error',
          'Load Failed'
        );
      } finally {
        setLoading(false);
      }
    };

    loadTeacher();
  }, [mode, teacherId]);

  // --------------------------------------------------
  // HELPERS
  // --------------------------------------------------

  const classLabel = (classId) => {
    const found = availableClasses.find(
      (c) => String(c.class_id) === String(classId)
    );

    return found
      ? formatClassName(found.class_name)
      : '';
  };

  const sectionsForClass = (classId) => {
    if (!classId) return [];

    return sectionsByClass[String(classId)] || [];
  };

  const subjectsForClass = (classId) => {
    if (!classId) return [];

    return subjectsByClass[String(classId)] || [];
  };

  // --------------------------------------------------
  // ADD CLASS ASSIGNMENT
  // --------------------------------------------------

  const addAssignment = () => {
    setAssignments((prev) => [
      ...prev,
      {
        class_id: '',
        sections: [],
        subjects: [],
        is_class_teacher: false,
      },
    ]);

    setErrors((prev) => ({
      ...prev,
      assignments: '',
      primary: '',
    }));
  };

  // --------------------------------------------------
  // REMOVE CLASS ASSIGNMENT
  // --------------------------------------------------

  const removeAssignment = (index) => {
    setAssignments((prev) =>
      prev.filter((_, i) => i !== index)
    );

    setPrimaryIndex((prev) => {
      if (prev === index) return -1;
      if (prev > index) return prev - 1;
      return prev;
    });

    setOpenDropdown(null);
  };

  // --------------------------------------------------
  // UPDATE CLASS ASSIGNMENT
  // --------------------------------------------------

  const updateAssignment = (index, patch) => {
    setAssignments((prev) =>
      prev.map((assignment, i) => {
        if (patch.is_class_teacher === true && i !== index) {
          return { ...assignment, is_class_teacher: false };
        }
        if (i !== index) return assignment;

        if (patch.class_id !== undefined) {
          return {
            ...assignment,
            class_id: patch.class_id,
            sections: [],
            subjects: [],
            is_class_teacher: false,
          };
        }

        if (patch.is_class_teacher === true) {
          return { ...assignment, is_class_teacher: true };
        }

        return {
          ...assignment,
          ...patch,
        };
      })
    );

    if (patch.class_id) {
      fetchSections(patch.class_id);
      fetchSubjects(patch.class_id);
    }
  };

  // --------------------------------------------------
  // TOGGLE SECTION
  // --------------------------------------------------

  const toggleSection = (index, section) => {
    setAssignments((prev) =>
      prev.map((assignment, i) =>
        i === index
          ? { ...assignment, sections: assignment.sections[0] === section ? [] : [section] }
          : assignment
      )
    );
    setOpenDropdown(null);
  };

  const toggleSubject = (index, subjectName) => {
    setAssignments((prev) =>
      prev.map((assignment, i) =>
        i === index
          ? { ...assignment, subjects: assignment.subjects[0] === subjectName ? [] : [subjectName] }
          : assignment
      )
    );
    setOpenDropdown(null);
  };

  // --------------------------------------------------
  // SET PRIMARY CLASS
  // --------------------------------------------------

  const markAsPrimary = (index) => {
    setPrimaryIndex(index);
  };

  // --------------------------------------------------
  // VALIDATION
  // --------------------------------------------------

  const validate = () => {
    const newErrors = {};

    if (!formData.teacher_id.trim()) {
      newErrors.teacher_id = 'Teacher ID is required';
    }

    if (!formData.full_name.trim()) {
      newErrors.full_name = 'Teacher Name is required';
    } else if (!isValidName(formData.full_name)) {
      newErrors.full_name =
        'Only letters, spaces, dots, hyphens and apostrophes';
    }

    if (!formData.email_id.trim()) {
      newErrors.email_id = 'Email is required';
    } else if (!isValidEmail(formData.email_id)) {
      newErrors.email_id = 'Please enter a valid email address';
    } else if (!isGmailEmail(formData.email_id)) {
      newErrors.email_id =
        'Teacher email must be a @gmail.com address';
    }

    if (
      formData.phone &&
      formData.phone.trim() !== '' &&
      !isValidPhone(formData.phone)
    ) {
      newErrors.phone = 'Enter a valid 10-digit mobile number';
    }

  

    const invalidAssignments = assignments.filter(
      (a) => !a.class_id || a.sections.length !== 1 || a.subjects.length !== 1
    );

    if (invalidAssignments.length > 0) {
      newErrors.assignments =
        'Every assignment needs exactly one class, one section and one subject.';
    }

    const assignmentKeys = assignments
      .filter((a) => a.class_id && a.sections[0] && a.subjects[0])
      .map((a) => `${a.class_id}::${a.sections[0]}::${a.subjects[0].toLowerCase()}`);

    if (new Set(assignmentKeys).size !== assignmentKeys.length) {
      newErrors.assignments =
        'This exact Class + Section + Subject assignment is already added.';
    }

    if (assignments.filter((a) => a.is_class_teacher).length > 1) {
      newErrors.assignments =
        'A teacher can be Class Teacher for only one assignment.';
    }

    if (assignments.length > 0 && primaryIndex < 0) {
      newErrors.primary =
        'Please mark one class as the primary class.';
    }

    if (
      primaryIndex >= 0 &&
      !assignments[primaryIndex]
    ) {
      newErrors.primary =
        'Please select a valid primary class.';
    }

    setErrors(newErrors);

    return Object.keys(newErrors).length === 0;
  };

  // --------------------------------------------------
  // SAVE TEACHER
  // --------------------------------------------------

  const handleSubmit = async () => {
    if (!validate()) {
      window.scrollTo({
        top: 0,
        behavior: 'smooth',
      });
      return;
    }

    setSaving(true);

    try {
      const primary =
        primaryIndex >= 0
          ? assignments[primaryIndex]
          : null;

      const classIdValue = primary?.class_id
        ? parseInt(primary.class_id, 10)
        : null;

      const section1Value = primary?.sections?.[0] || '';
      const section2Value = primary?.sections?.[1] || '';

      const allSelectedSubjects = [
        ...new Set(
          assignments.flatMap((a) => a.subjects)
        ),
      ];

      // Convert class-wise UI into existing section-wise API format.
      const classMapPayload = assignments.map((assignment) => ({
        class_id: parseInt(assignment.class_id, 10),
        section: assignment.sections[0],
        subjects: [assignment.subjects[0]],
        is_class_teacher: assignment.is_class_teacher,
      }));

      const payload = {
        teacher_id: formData.teacher_id,
        name: formData.full_name.trim(),

        subject: allSelectedSubjects[0] || null,

        qualification:
          formData.qualification?.trim() || null,

        class_id: classIdValue,
        section_1: section1Value,
        section_2: section2Value,

        role: formData.role,

        is_class_teacher:
          primary?.is_class_teacher || false,

        subjects: allSelectedSubjects.join(', '),

        contact: formData.phone
          ? normalizePhone(formData.phone)
          : null,

        email: formData.email_id.trim(),

        status: formData.is_active
          ? 'Active'
          : 'Inactive',

        class_map: classMapPayload,
      };

      const url = `${API_BASE_URL}/teachers`;
      const method = mode === 'edit' ? 'PUT' : 'POST';

      const response = await fetchApi(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (response.ok) {
        if (typeof onSuccess === 'function') {
          onSuccess();
        }
      } else {
        showAlert(
          data.error || 'Failed to save teacher',
          'error',
          'Could Not Save'
        );
      }
    } catch (err) {
      console.error('Error saving teacher:', err);

      showAlert(
        'A network error occurred.',
        'error',
        'Network Error'
      );
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // LOADING SCREEN
  // --------------------------------------------------

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex items-center justify-center">
        <div className="text-white/70">
          Loading teacher…
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <>
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-6">
        <div className="max-w-5xl mx-auto">

          {/* PAGE HEADER */}

          <div className="mb-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition"
              aria-label="Back"
            >
              <ArrowLeft size={20} />
            </button>

            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white">
                {mode === 'add' ? 'Add Teacher' : 'Edit Teacher'}
              </h1>

              <p className="text-white/60 text-sm mt-1">
                Enter the teacher details and assign classes and sections.
              </p>
            </div>
          </div>

          {/* TEACHER DETAILS */}

          <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-4 sm:p-6 mb-4">

            <h2 className="text-lg font-semibold text-white mb-4">
              Teacher Details
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* Teacher ID */}

              <div>
                <label className="block text-sm font-medium text-white/80 mb-1">
                  Teacher ID *
                </label>

             <input
  type="text"
  value={formData.teacher_id}
  onChange={(e) =>
    setFormData((prev) => ({
      ...prev,
      teacher_id: e.target.value.trimStart(),
    }))
  }
  readOnly={mode === 'edit'}
  placeholder="Enter Teacher ID"
  className="w-full px-3 py-2 bg-white/5 border border-white/20 rounded-lg text-white"
/>

                {errors.teacher_id && (
                  <p className="mt-1 text-xs text-red-400">
                    {errors.teacher_id}
                  </p>
                )}
              </div>

              {/* Full Name */}

              <div>
                <label className="block text-sm font-medium text-white/80 mb-1">
                  Full Name *
                </label>

                <input
                  type="text"
                  value={formData.full_name}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      full_name: e.target.value,
                    })
                  }
                  placeholder="Priya Sharma"
                  className={`w-full px-3 py-2 bg-white/10 border ${
                    errors.full_name
                      ? 'border-red-500'
                      : 'border-white/20'
                  } rounded-lg text-white placeholder-white/40 focus:outline-none focus:border-blue-500`}
                />

                {errors.full_name && (
                  <p className="mt-1 text-xs text-red-400">
                    {errors.full_name}
                  </p>
                )}
              </div>

              {/* Email */}

              <div>
                <label className="block text-sm font-medium text-white/80 mb-1">
                  Email Address *{' '}
                  <span className="text-xs text-white/40">
                    (gmail only)
                  </span>
                </label>

                <input
                  type="email"
                  value={formData.email_id}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      email_id: e.target.value,
                    })
                  }
                  placeholder="teacher@gmail.com"
                  className={`w-full px-3 py-2 bg-white/10 border ${
                    errors.email_id
                      ? 'border-red-500'
                      : 'border-white/20'
                  } rounded-lg text-white placeholder-white/40 focus:outline-none focus:border-blue-500`}
                />

                {errors.email_id && (
                  <p className="mt-1 text-xs text-red-400">
                    {errors.email_id}
                  </p>
                )}
              </div>

              {/* Phone */}

              <div>
                <label className="block text-sm font-medium text-white/80 mb-1">
                  Phone Number
                </label>

                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      phone: e.target.value
                        .replace(/\D/g, '')
                        .slice(0, 10),
                    })
                  }
                  placeholder="10-digit mobile"
                  className={`w-full px-3 py-2 bg-white/10 border ${
                    errors.phone
                      ? 'border-red-500'
                      : 'border-white/20'
                  } rounded-lg text-white placeholder-white/40 focus:outline-none focus:border-blue-500`}
                />

                {errors.phone && (
                  <p className="mt-1 text-xs text-red-400">
                    {errors.phone}
                  </p>
                )}
              </div>

              {/* Qualification */}

              <div>
                <label className="block text-sm font-medium text-white/80 mb-1">
                  Qualification
                </label>

                <input
                  type="text"
                  value={formData.qualification}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      qualification: e.target.value,
                    })
                  }
                  placeholder="e.g., M.Sc, B.Ed"
                  className={`w-full px-3 py-2 bg-white/10 border ${
                    errors.qualification
                      ? 'border-red-500'
                      : 'border-white/20'
                  } rounded-lg text-white placeholder-white/40 focus:outline-none focus:border-blue-500`}
                />

                {errors.qualification && (
                  <p className="mt-1 text-xs text-red-400">
                    {errors.qualification}
                  </p>
                )}
              </div>

  

              
              {/* Active */}

              <div className="md:col-span-2">
                <label className="flex items-center gap-2 text-sm text-white/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.is_active}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        is_active: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-blue-500"
                  />

                  Active (visible in Faculty and Student dashboards)
                </label>
              </div>

            </div>
          </div>

          {/* ASSIGN CLASSES */}

          <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-4 sm:p-6 mb-4">

            <div className="mb-5">
              <h2 className="text-lg font-semibold text-white">
                Class Assignments
              </h2>

              <p className="text-white/60 text-sm mt-1">
                Add one assignment per Class, Section and Subject. A teacher can be Class Teacher for only one assignment.
              </p>
            </div>

            {errors.assignments && (
              <div className="mb-3 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
                {errors.assignments}
              </div>
            )}

            {errors.primary && (
              <div className="mb-3 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
                {errors.primary}
              </div>
            )}

            {/* EMPTY STATE */}

            {assignments.length === 0 && (
              <div className="text-center text-white/50 text-sm py-8 border border-dashed border-white/15 rounded-xl mb-4">
                No class assignments yet.
                <br />
                Click Add Class Assignment to begin.
              </div>
            )}

            {/* CLASS CARDS */}

            <div className="space-y-4">

              {assignments.map((a, idx) => {
                const isPrimary = primaryIndex === idx;

                const classTeacherTakenByAnother = assignments.some(
                  (item, i) => i !== idx && item.is_class_teacher
                );

                const currentSections = sectionsForClass(a.class_id);
                const currentSubjects = subjectsForClass(a.class_id);

                return (
                  <div
                    key={idx}
                    className={`rounded-xl border overflow-visible ${
                      isPrimary
                        ? 'border-blue-500/70 bg-blue-500/5'
                        : 'border-white/15 bg-white/5'
                    }`}
                  >

                    {/* CARD HEADER */}

                    <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 bg-white/5 rounded-t-xl">

                      <div className="flex items-center gap-3 flex-wrap">

                        <GraduationCap
                          size={25}
                          className="text-white"
                        />

                        {a.class_id ? (
                          <span className="text-white font-semibold">
                            {classLabel(a.class_id)}
                          </span>
                        ) : (
                          <select
                            value=""
                            onChange={(e) =>
                              updateAssignment(idx, {
                                class_id: e.target.value,
                              })
                            }
                            className="px-3 py-2 bg-slate-800 border border-white/20 rounded-lg text-white text-sm focus:outline-none focus:border-blue-500"
                          >
                            <option value="">
                              Select Class
                            </option>

                            {availableClasses.map((cls) => (
                              <option
                                key={cls.class_id}
                                value={cls.class_id}
                              >
                                {formatClassName(cls.class_name)}
                              </option>
                            ))}
                          </select>
                        )}

                        {isPrimary && (
                          <span className="px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold">
                            <Check
                              size={12}
                              className="inline mr-1"
                            />
                            Primary
                          </span>
                        )}

                     

                      </div>

                      <div className="flex items-center gap-2">

                        {a.class_id && a.sections.length === 1 && (
                          <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                            a.is_class_teacher
                              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                              : 'bg-white/10 border-white/20 text-white/80'
                          } ${classTeacherTakenByAnother ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                            <input
                              type="checkbox"
                              checked={!!a.is_class_teacher}
                              disabled={classTeacherTakenByAnother && !a.is_class_teacher}
                              onChange={(e) =>
                                updateAssignment(idx, { is_class_teacher: e.target.checked })
                              }
                              className="accent-emerald-500"
                            />
                            Is Class Teacher?
                          </label>
                        )}

                        {!isPrimary && (
                          <button
                            type="button"
                            onClick={() => markAsPrimary(idx)}
                            className="px-3 py-1 rounded-lg text-xs font-semibold bg-white/10 text-white/80 hover:bg-blue-600 transition"
                          >
                            Set as Primary
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => removeAssignment(idx)}
                          className="p-2 rounded-lg text-red-400 bg-red-500/10 hover:bg-red-500/20 transition"
                          aria-label="Remove class assignment"
                        >
                          <X size={16} />
                        </button>

                      </div>
                    </div>

                    {/* CARD CONTENT */}

                    {a.class_id && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">

                        {/* SECTION SELECT */}

                        <div>
                          <label className="block text-sm font-semibold text-white/90 mb-2">
                            Section *
                          </label>

                          <div className="relative">

                            <button
                              type="button"
                              onClick={() =>
                                setOpenDropdown(
                                  openDropdown === `${idx}-sections`
                                    ? null
                                    : `${idx}-sections`
                                )
                              }
                              className="w-full min-h-[43px] px-3 py-2 bg-white/10 border border-white/25 rounded-lg text-white flex items-center justify-between gap-2"
                            >
                              <div className="flex flex-wrap items-center gap-2">

                                {a.sections.length > 0 ? (
                                  a.sections.map((section) => (
                                    <span
                                      key={section}
                                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-500/40 text-white text-sm"
                                    >
                                      {section}

                                      <span
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleSection(idx, section);
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            toggleSection(idx, section);
                                          }
                                        }}
                                      >
                                        <X size={13} />
                                      </span>
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-white/45 text-sm">
                                    Select Section
                                  </span>
                                )}

                              </div>

                              <ChevronDown size={18} />
                            </button>

                            {openDropdown === `${idx}-sections` && (
                              <div className="absolute z-40 mt-1 w-full max-h-52 overflow-y-auto bg-slate-900 border border-white/20 rounded-lg shadow-xl">

                                {[
                                  ...new Set([
                                    ...currentSections,
                                    ...a.sections,
                                  ]),
                                ].map((section) => {
                                  const selected =
                                    a.sections.includes(section);

                                  return (
                                    <button
                                      key={section}
                                      type="button"
                                      onClick={() =>
                                        toggleSection(idx, section)
                                      }
                                      className="w-full px-3 py-2 flex items-center justify-between text-sm text-white hover:bg-blue-500/20"
                                    >
                                      {section}

                                      {selected && (
                                        <Check
                                          size={16}
                                          className="text-blue-400"
                                        />
                                      )}
                                    </button>
                                  );
                                })}

                                {currentSections.length === 0 && (
                                  <p className="p-3 text-sm text-white/50">
                                    No sections found for this class.
                                  </p>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setOpenDropdown(null)}
                                  className="w-full px-3 py-2 text-left text-xs text-blue-300 border-t border-white/10"
                                >
                                  Done
                                </button>
                              </div>
                            )}

                          </div>
                        </div>

                        {/* SUBJECT SELECT */}

                        <div>
                          <label className="block text-sm font-semibold text-white/90 mb-2">
                            Subject *
                            <span className="text-white/40 font-normal ml-2">
                              ({classLabel(a.class_id)})
                            </span>
                          </label>

                          <div className="relative">

                            <button
                              type="button"
                              onClick={() =>
                                setOpenDropdown(
                                  openDropdown === `${idx}-subjects`
                                    ? null
                                    : `${idx}-subjects`
                                )
                              }
                              className="w-full min-h-[43px] px-3 py-2 bg-white/10 border border-white/25 rounded-lg text-white flex items-center justify-between gap-2"
                            >
                              <div className="flex flex-wrap items-center gap-2">

                                {a.subjects.length > 0 ? (
                                  a.subjects.map((subject) => (
                                    <span
                                      key={subject}
                                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-500/40 text-white text-sm"
                                    >
                                      {subject}

                                      <span
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleSubject(idx, subject);
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            toggleSubject(idx, subject);
                                          }
                                        }}
                                      >
                                        <X size={13} />
                                      </span>
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-white/45 text-sm">
                                    Select Subject
                                  </span>
                                )}

                              </div>

                              <ChevronDown size={18} />
                            </button>

                            {openDropdown === `${idx}-subjects` && (
                              <div className="absolute z-40 mt-1 w-full bg-slate-900 border border-white/20 rounded-lg shadow-xl overflow-hidden">

                                <div className="p-2 border-b border-white/10">
                                  <input
                                    type="text"
                                    value={subjectSearch[idx] || ''}
                                    onChange={(e) =>
                                      setSubjectSearch((prev) => ({
                                        ...prev,
                                        [idx]: e.target.value,
                                      }))
                                    }
                                    placeholder="Search subjects..."
                                    className="w-full px-3 py-2 bg-white/10 border border-white/15 rounded-lg text-white text-sm placeholder-white/40 focus:outline-none focus:border-blue-500"
                                  />
                                </div>

                                <div className="max-h-48 overflow-y-auto">

                                  {currentSubjects
                                    .filter((subject) =>
                                      subject.subject_name
                                        ?.toLowerCase()
                                        .includes(
                                          (
                                            subjectSearch[idx] || ''
                                          ).toLowerCase()
                                        )
                                    )
                                    .map((subject) => {
                                      const name =
                                        subject.subject_name;

                                      const selected =
                                        a.subjects.includes(name);

                                      return (
                                        <button
                                          key={name}
                                          type="button"
                                          onClick={() =>
                                            toggleSubject(idx, name)
                                          }
                                          className="w-full px-3 py-2 flex items-center justify-between text-sm text-white hover:bg-blue-500/20"
                                        >
                                          {name}

                                          {selected && (
                                            <Check
                                              size={16}
                                              className="text-blue-400"
                                            />
                                          )}
                                        </button>
                                      );
                                    })}

                                  {currentSubjects.length === 0 && (
                                    <p className="p-3 text-sm text-white/50">
                                      No subjects found for this class.
                                    </p>
                                  )}

                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenDropdown(null);
                                    setSubjectSearch((prev) => ({
                                      ...prev,
                                      [idx]: '',
                                    }));
                                  }}
                                  className="w-full px-3 py-2 text-left text-xs text-blue-300 border-t border-white/10"
                                >
                                  Done
                                </button>

                              </div>
                            )}

                          </div>
                        </div>

                      </div>
                    )}

                    {!a.class_id && (
                      <p className="px-4 pb-4 text-xs text-white/40">
                        Select a class to assign its sections and subjects.
                      </p>
                    )}

                  </div>
                );
              })}

            </div>

            {/* ADD CLASS BUTTON */}

            <button
              type="button"
              onClick={addAssignment}
              className="mt-5 w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 bg-white/10 text-white rounded-xl font-semibold border border-white/15 hover:bg-white/20 transition"
            >
              <Plus size={18} />
              Add Class Assignment
            </button>

          </div>

          {/* ACTION BUTTONS */}

          <div className="flex flex-col sm:flex-row justify-end gap-3">

            <button
              type="button"
              onClick={onCancel}
              className="px-6 py-3 bg-white/10 text-white rounded-xl font-semibold hover:bg-white/20 transition"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className="flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-500 hover:shadow-lg transition disabled:opacity-50"
            >
              <Save size={18} />

              {saving
                ? 'Saving…'
                : mode === 'add'
                  ? 'Save Teacher'
                  : 'Update Teacher'}
            </button>

          </div>

        </div>
      </div>

      {/* ALERT MODAL */}

      <AlertModal
        isOpen={alertState.isOpen}
        title={alertState.title}
        message={alertState.message}
        variant={alertState.variant}
        onClose={closeAlert}
      />

    </>
  );
};

export default TeacherFormPage;
