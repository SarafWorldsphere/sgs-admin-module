'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  Bell, Calendar, Plus, Search, Edit2, Trash2,
  X, Megaphone, CalendarPlus, Eye, Users
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ConfirmModal from '../../../components/ConfirmModal';
import AlertModal from '../../../components/AlertModal';
import NotificationViewModal from '../../../components/NotificationViewModal';
import { fetchApi } from '../../../lib/fetchApi';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || '/admin/api';

const OPTION_STYLE = {
  color: '#111827',
  backgroundColor: '#ffffff',
};

type RecipientRole = 'student' | 'teacher' | 'parent' | 'all';

type TargetType =
  | 'all'
  | 'class'
  | 'section'
  | 'selected'
  | 'class_teacher'
  | 'subject'
  | 'student_parent';

interface TargetDetails {
  class_id?: string | number;
  section?: string;
  subject_name?: string;
  student_id?: string | number;
  student_ids?: (string | number)[];
}

interface NotificationFormData {
  title: string;
  message: string;
  date: string;
  applicable_class: string;
  type: string;
  recipient_role: RecipientRole;
  target_type: TargetType;
  target_details: TargetDetails;
}

const EMPTY_FORM: NotificationFormData = {
  title: '',
  message: '',
  date: '',
  applicable_class: 'all',
  type: 'event',
  recipient_role: 'student',
  target_type: 'all',
  target_details: {},
};

export default function OthersPage() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('notifications');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState('add');
  const [modalFor, setModalFor] = useState('notice');
  const [selectedItem, setSelectedItem] = useState<any>(null);

  const [validationError, setValidationError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [viewItem, setViewItem] = useState<any>(null);

  const [alertState, setAlertState] = useState({
    isOpen: false,
    title: '',
    message: '',
    variant: 'error',
  });

  const [students, setStudents] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [sections, setSections] = useState<any[]>([]);

  const [lookupLoading, setLookupLoading] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  const [formData, setFormData] =
    useState<NotificationFormData>(EMPTY_FORM);

  const showAlert = (
    message: string,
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

 const getTodayDate = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const values: Record<string, string> = {};

  parts.forEach((part) => {
    if (part.type !== 'literal') {
      values[part.type] = part.value;
    }
  });

  return `${values.year}-${values.month}-${values.day}`;
};
  useEffect(() => {
    fetchNotifications();
    fetchEvents();
    loadRecipientData();
  }, []);

  const fetchNotifications = async () => {
    try {
      const response = await fetchApi(`${API_BASE_URL}/notices`);

      if (!response.ok) {
        setNotifications([]);
        return;
      }

      const data = await response.json();
      setNotifications(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching notices:', error);
      setNotifications([]);
    }
  };

  const fetchEvents = async () => {
    try {
      const response = await fetchApi(`${API_BASE_URL}/events`);

      if (!response.ok) {
        setEvents([]);
        return;
      }

      const data = await response.json();
      setEvents(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching events:', error);
      setEvents([]);
    } finally {
      setLoading(false);
    }
  };

  const loadRecipientData = async () => {
    setLookupLoading(true);

    try {
      const [
        studentRes,
        teacherRes,
        subjectRes,
        classRes,
      ] = await Promise.all([
        fetchApi(`${API_BASE_URL}/students`),
        fetchApi(`${API_BASE_URL}/teachers`),
        fetchApi(`${API_BASE_URL}/subjects`),
        fetchApi(`${API_BASE_URL}/classes`),
      ]);

      if (studentRes.ok) {
        const data = await studentRes.json();
        setStudents(Array.isArray(data) ? data : []);
      }

      if (teacherRes.ok) {
        const data = await teacherRes.json();
        setTeachers(Array.isArray(data) ? data : []);
      }

      if (subjectRes.ok) {
        const data = await subjectRes.json();
        setSubjects(Array.isArray(data) ? data : []);
      }

      if (classRes.ok) {
        const data = await classRes.json();
        setClasses(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error('Error loading recipient data:', error);
    } finally {
      setLookupLoading(false);
    }
  };

  const loadSections = async (classId: string | number) => {
    if (!classId) {
      setSections([]);
      return;
    }

    try {
      const response = await fetchApi(
        `${API_BASE_URL}/sections?class_id=${encodeURIComponent(String(classId))}`
      );

      if (!response.ok) {
        setSections([]);
        return;
      }

      const data = await response.json();
      setSections(Array.isArray(data.sections) ? data.sections : []);
    } catch (error) {
      console.error('Error loading sections:', error);
      setSections([]);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '-';

    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;

    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];

    return `${String(date.getDate()).padStart(2, '0')}-${months[date.getMonth()]}-${date.getFullYear()}`;
  };

  // --------------------------------------------------
  // Recipient selection
  // --------------------------------------------------

  const changeRecipientRole = (role: RecipientRole) => {
    setFormData((prev) => ({
      ...prev,
      recipient_role: role,
      target_type: 'all',
      target_details: {},
      applicable_class: 'all',
    }));

    setSections([]);
    setStudentSearch('');
    setValidationError('');
  };

  const changeTargetType = (target: TargetType) => {
    setFormData((prev) => ({
      ...prev,
      target_type: target,
      target_details: {},
      applicable_class: 'all',
    }));

    setSections([]);
    setStudentSearch('');
    setValidationError('');
  };

  const changeTargetClass = async (classId: string) => {
    setFormData((prev) => ({
      ...prev,
      applicable_class: classId || 'all',
      target_details: {
        class_id: classId,
      },
    }));

    setSections([]);
    setStudentSearch('');

    if (classId) {
      await loadSections(classId);
    }
  };

  const changeTargetSection = (section: string) => {
    setFormData((prev) => ({
      ...prev,
      target_details: {
        ...prev.target_details,
        section,
      },
    }));

    setStudentSearch('');
  };

  const updateSubject = (subjectName: string) => {
    setFormData((prev) => ({
      ...prev,
      target_details: {
        subject_name: subjectName,
      },
    }));
  };

  // Store student_id only. Admission Number is used only for searching/display.
  const toggleStudent = (student: any) => {
    const studentId = student.student_id;

    if (studentId === undefined || studentId === null) {
      return;
    }

    setFormData((prev) => {
      const current = prev.target_details.student_ids || [];

      const exists = current.some(
        (id) => String(id) === String(studentId)
      );

      return {
        ...prev,
        target_details: {
          ...prev.target_details,
          student_ids: exists
            ? current.filter(
                (id) => String(id) !== String(studentId)
              )
            : [...current, studentId],
        },
      };
    });
  };

  const filteredStudents = useMemo(() => {
    const classId = formData.target_details.class_id;
    const section = formData.target_details.section;
    const search = studentSearch.trim().toLowerCase();

    return students.filter((student) => {
      if (classId && String(student.class_id) !== String(classId)) {
        return false;
      }

      if (section && String(student.section) !== String(section)) {
        return false;
      }

      if (!search) return true;

      return (
        String(student.full_name || '').toLowerCase().includes(search) ||
        String(student.admission_no || '').toLowerCase().includes(search) ||
        String(student.roll_no || '').toLowerCase().includes(search)
      );
    });
  }, [students, studentSearch, formData.target_details]);

  // --------------------------------------------------
  // Validation
  // --------------------------------------------------

  const validateForm = () => {
    if (!formData.title.trim()) {
      setValidationError('Title is required');
      return false;
    }

    if (!formData.message.trim()) {
      setValidationError('Message is required');
      return false;
    }

    if (!formData.date) {
      setValidationError('Date is required');
      return false;
    }
    if (modalFor === 'notice' && formData.date !== getTodayDate()) {
  setValidationError(
    'Notification date must be today. Past and future dates are not allowed.'
  );
  return false;
}

    if (modalFor === 'notice') {
      const details = formData.target_details;

      if (
        formData.recipient_role === 'student' &&
        ['class', 'section', 'selected'].includes(formData.target_type) &&
        !details.class_id
      ) {
        setValidationError('Please select a class');
        return false;
      }

      if (
        formData.recipient_role === 'student' &&
        formData.target_type === 'section' &&
        !details.section
      ) {
        setValidationError('Please select a section');
        return false;
      }

      if (
        formData.recipient_role === 'student' &&
        formData.target_type === 'selected' &&
        !(details.student_ids?.length)
      ) {
        setValidationError('Please select at least one student');
        return false;
      }

      if (
        formData.recipient_role === 'teacher' &&
        formData.target_type === 'subject' &&
        !details.subject_name
      ) {
        setValidationError('Please select a subject');
        return false;
      }

      if (
        formData.recipient_role === 'parent' &&
        formData.target_type === 'student_parent' &&
        !details.student_id
      ) {
        setValidationError('Please select a student');
        return false;
      }
    }

    setValidationError('');
    return true;
  };

  // --------------------------------------------------
  // Save notification / event
  // --------------------------------------------------

  const handleAdd = async () => {
    if (!validateForm()) return;

    const apiEndpoint =
      modalFor === 'notice' ? 'notices' : 'events';

    const payload: Record<string, any> = {
      title: formData.title,
      message: formData.message,
      date: formData.date,
      applicable_class: formData.applicable_class,
    };

    if (modalType === 'modify' && selectedItem?.id) {
      payload.id = selectedItem.id;
    }

    if (modalFor === 'event') {
      payload.type = formData.type || 'event';
    } else {
      payload.recipient_role = formData.recipient_role;
      payload.target_type = formData.target_type;
      payload.target_details = formData.target_details;
    }

    try {
      const response = await fetchApi(
        `${API_BASE_URL}/${apiEndpoint}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      if (response.ok) {
        if (modalFor === 'notice') {
          await fetchNotifications();
        } else {
          await fetchEvents();
        }

        setIsModalOpen(false);
        resetForm();

        showAlert(
          `${modalFor === 'notice' ? 'Notification' : 'Event'} saved successfully`,
          'success',
          'Success'
        );
      } else {
        const error = await response.json();

        showAlert(
          error.error || `Failed to save ${modalFor}`,
          'error',
          'Save Failed'
        );
      }
    } catch (error) {
      console.error('Save error:', error);
      showAlert('A network error occurred.', 'error', 'Network Error');
    }
  };

  // --------------------------------------------------
  // Status
  // --------------------------------------------------

  const handleToggleStatus = async (item: any) => {
    const isNotice = activeTab === 'notifications';
    const endpoint = isNotice ? 'notices' : 'events';

    const currentStatus = item.status || 'Active';
    const newStatus =
      currentStatus === 'Active' ? 'Inactive' : 'Active';

    const updateList = (list: any[]) =>
      list.map((entry) =>
        entry.id === item.id
          ? { ...entry, status: newStatus }
          : entry
      );

    if (isNotice) {
      setNotifications((prev) => updateList(prev));
    } else {
      setEvents((prev) => updateList(prev));
    }

    try {
      const response = await fetchApi(
        `${API_BASE_URL}/${endpoint}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: item.id,
            status: newStatus,
          }),
        }
      );

      if (!response.ok) {
        const revert = (list: any[]) =>
          list.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: currentStatus }
              : entry
          );

        if (isNotice) {
          setNotifications((prev) => revert(prev));
        } else {
          setEvents((prev) => revert(prev));
        }

        showAlert('Failed to update status', 'error', 'Update Failed');
        return;
      }

      if (isNotice) await fetchNotifications();
      else await fetchEvents();
    } catch (error) {
      console.error('Status update error:', error);
      showAlert('Network error. Please try again.', 'error', 'Network Error');
    }
  };

  // --------------------------------------------------
  // Delete
  // --------------------------------------------------

  const handleDelete = (id: string | number, type: string) => {
    setDeleteTarget({ id, type });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    const { id, type } = deleteTarget;
    const endpoint = type === 'notice' ? 'notices' : 'events';

    try {
      const response = await fetchApi(
        `${API_BASE_URL}/${endpoint}?id=${id}`,
        { method: 'DELETE' }
      );

      if (response.ok) {
        if (type === 'notice') await fetchNotifications();
        else await fetchEvents();
      } else {
        showAlert(`Failed to delete ${type}`, 'error', 'Delete Failed');
      }
    } catch (error) {
      console.error('Delete error:', error);
      showAlert('An error occurred while deleting.', 'error', 'Error');
    } finally {
      setDeleteTarget(null);
    }
  };

  // --------------------------------------------------
  // Reset / Modal
  // --------------------------------------------------

  const resetForm = () => {
    setFormData({
      ...EMPTY_FORM,
      date: getTodayDate(),
    });

    setSelectedItem(null);
    setValidationError('');
    setSections([]);
    setStudentSearch('');
  };

  const openModal = async (
    type: string,
    item: any = null,
    forType = 'notice'
  ) => {
    setModalType(type);
    setModalFor(forType);
    setValidationError('');

    if (type === 'add') {
      resetForm();
    } else if (item) {
      setSelectedItem(item);

      setFormData({
        ...EMPTY_FORM,
        title: item.title || '',
        message: item.message || '',
        date: item.date
          ? String(item.date).split('T')[0]
          : getTodayDate(),
        applicable_class: item.applicable_class || 'all',
        type: item.type || 'event',
        recipient_role: item.recipient_role || 'student',
        target_type: item.target_type || 'all',
        target_details: item.target_details || {},
      });

      if (item.target_details?.class_id) {
        await loadSections(item.target_details.class_id);
      }
    }

    setIsModalOpen(true);
  };

  // --------------------------------------------------
  // Display helpers
  // --------------------------------------------------
const getClassName = (classId: string | number) => {
  const classItem = classes.find((cls) =>
    (cls.class_ids || [cls.class_id]).some(
      (id: string | number) => String(id) === String(classId)
    )
  );

  return classItem?.class_name || `Class ${classId}`;
};

const getTargetLabel = (item: any) => {
  const role = item.recipient_role;
  const target = item.target_type;
  const details = item.target_details || {};

  if (!role) return 'Legacy Notice';

  if (role === 'student') {
    if (target === 'all') return 'All Students';

    if (target === 'class') {
      return getClassName(details.class_id);
    }

    if (target === 'section') {
      return `${getClassName(details.class_id)} - Section ${details.section}`;
    }

    if (target === 'selected') {
      return `${getClassName(details.class_id)} - ${details.student_ids?.length || 0} Selected Students`;
    }
  }

  if (role === 'teacher') {
    if (target === 'all') return 'All Teachers';
    if (target === 'class_teacher') return 'Class Teachers';

    if (target === 'subject') {
      return `Subject Teachers - ${details.subject_name || '-'}`;
    }
  }

  if (role === 'parent') {
    if (target === 'all') return 'All Parents';

    if (target === 'individual') {
      return item.target_parent_names || 'Parent';
    }

    if (target === 'student_parent') {
      return item.target_parent_names
        ? `Parents: ${item.target_parent_names}`
        : 'Parents of Selected Student';
    }
  }

  return 'Legacy Notice';
};

  const filteredNotifications = notifications.filter((item) => {
    const term = searchTerm.toLowerCase();

    return (
      (item.title || '').toLowerCase().includes(term) ||
      (item.message || '').toLowerCase().includes(term) ||
      getTargetLabel(item).toLowerCase().includes(term)
    );
  });

  const filteredEvents = events.filter((item) => {
    const term = searchTerm.toLowerCase();

    return (
      (item.title || '').toLowerCase().includes(term) ||
      (item.message || '').toLowerCase().includes(term)
    );
  });

  const currentData =
    activeTab === 'notifications'
      ? filteredNotifications
      : filteredEvents;

  const role = formData.recipient_role;
  const target = formData.target_type;
  const details = formData.target_details;

  const parentStudents = students.filter((student) => {
    const classId = details.class_id;
    const section = details.section;

    if (classId && String(student.class_id) !== String(classId)) {
      return false;
    }

    if (section && String(student.section) !== String(section)) {
      return false;
    }

    return true;
  });

  const selectedStudents = details.student_ids || [];

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-6">
      <div className="max-w-7xl mx-auto">

        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2 flex items-center gap-2 sm:gap-3">
            <Megaphone className="w-8 h-8 text-blue-400" />
            Communication & Events
          </h1>
          <p className="text-white/60">
            Manage notifications, tours, and school functions
          </p>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-3 mb-6">
          <button
            onClick={() => setActiveTab('notifications')}
            className={`px-5 py-3 rounded-xl font-semibold ${
              activeTab === 'notifications'
                ? 'bg-blue-600 text-white'
                : 'bg-white/10 text-white/70'
            }`}
          >
            <Bell className="inline w-4 h-4 mr-2" />
            Notifications ({notifications.length})
          </button>

          <button
            onClick={() => setActiveTab('events')}
            className={`px-5 py-3 rounded-xl font-semibold ${
              activeTab === 'events'
                ? 'bg-purple-600 text-white'
                : 'bg-white/10 text-white/70'
            }`}
          >
            <Calendar className="inline w-4 h-4 mr-2" />
            Events ({events.length})
          </button>
        </div>

        {/* Add */}
        <div className="mb-6">
          <button
            onClick={() =>
              openModal(
                'add',
                null,
                activeTab === 'notifications' ? 'notice' : 'event'
              )
            }
            className="px-6 py-3 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-semibold flex items-center gap-2"
          >
            {activeTab === 'notifications'
              ? <><Plus size={18} /> Add Notice</>
              : <><CalendarPlus size={18} /> Add Event</>}
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-6">
          <input
            type="text"
            placeholder={`Search ${activeTab}...`}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40"
          />
          <Search className="absolute right-3 top-3 text-white/40" />
        </div>

        {/* Saved records */}
        <div className="bg-white/5 rounded-2xl overflow-hidden border border-white/10">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px]">
              <thead className="bg-white/10">
                <tr>
                  <th className="p-4 text-left text-white">Title</th>
                  <th className="p-4 text-left text-white">Message</th>
                  {activeTab === 'notifications' && (
                    <th className="p-4 text-left text-white">Applicable For / Target</th>
                  )}
                  <th className="p-4 text-left text-white">Date</th>
                  <th className="p-4 text-left text-white">Status</th>
                  <th className="p-4 text-left text-white">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-white/10">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-white/60">
                      Loading...
                    </td>
                  </tr>
                ) : currentData.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-white/60">
                      No {activeTab} found
                    </td>
                  </tr>
                ) : (
                  currentData.map((item, index) => (
                    <tr key={item.id || index}>
                      <td className="p-4 text-white">
                        {item.title || '-'}
                      </td>

                      <td className="p-4 text-white/70 max-w-xs truncate">
                        {item.message || '-'}
                      </td>

                      {activeTab === 'notifications' && (
                        <td className="p-4 text-white/80">
                          <div className="capitalize">
                            {item.recipient_role || 'Legacy'}
                          </div>
                          <div className="text-xs text-blue-300">
                            {getTargetLabel(item)}
                          </div>
                        </td>
                      )}

                      <td className="p-4 text-white/70">
                        {formatDate(item.date)}
                      </td>

                      <td className="p-4">
                        <button
                          onClick={() => handleToggleStatus(item)}
                          className={`px-3 py-1 rounded-full text-xs ${
                            (item.status || 'Active') === 'Active'
                              ? 'bg-green-500/20 text-green-400'
                              : 'bg-red-500/20 text-red-400'
                          }`}
                        >
                          {item.status || 'Active'}
                        </button>
                      </td>

                      <td className="p-4">
                        <div className="flex gap-2">
                          <button
                            onClick={() => setViewItem(item)}
                            className="p-2 bg-gray-500/20 text-gray-300 rounded-lg"
                            title="View"
                          >
                            <Eye size={16} />
                          </button>

                          <button
                            onClick={() =>
                              openModal(
                                'modify',
                                item,
                                activeTab === 'notifications' ? 'notice' : 'event'
                              )
                            }
                            className="p-2 bg-blue-500/20 text-blue-400 rounded-lg"
                            title="Edit"
                          >
                            <Edit2 size={16} />
                          </button>

                          <button
                            onClick={() =>
                              handleDelete(
                                item.id,
                                activeTab === 'notifications' ? 'notice' : 'event'
                              )
                            }
                            className="p-2 bg-red-500/20 text-red-400 rounded-lg"
                            title="Delete"
                          >
                            <Trash2 size={16} />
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
      </div>

      {/* Add / Edit Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-50 p-3"
            onClick={() => {
              setIsModalOpen(false);
              resetForm();
            }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl p-5 sm:p-8 w-full max-w-2xl border border-white/20 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-bold text-white">
                  {modalType === 'add'
                    ? `Add New ${modalFor === 'notice' ? 'Notice' : 'Event'}`
                    : `Modify ${modalFor === 'notice' ? 'Notice' : 'Event'}`}
                </h2>

                <button
                  onClick={() => {
                    setIsModalOpen(false);
                    resetForm();
                  }}
                  className="text-white/50 hover:text-white"
                >
                  <X size={22} />
                </button>
              </div>

              {validationError && (
                <div className="bg-red-500/20 border border-red-500/50 rounded-xl p-3 text-red-300 text-sm mb-4">
                  {validationError}
                </div>
              )}

              <div className="space-y-4">

                {/* Notification targeting */}
                {modalFor === 'notice' && (
                  <div className="rounded-xl border border-blue-400/30 bg-blue-500/10 p-4 space-y-4">
                    <div className="flex items-center gap-2 text-blue-300 font-semibold">
                      <Users size={18} />
                      Notification Recipient
                    </div>

                    <div>
                      <label className="text-white/70 text-sm block mb-1">
                        Applicable For *
                      </label>

                      <select
                        value={role}
                        onChange={(e) =>
                          changeRecipientRole(e.target.value as RecipientRole)
                        }
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                      >
                        <option value="all" style={OPTION_STYLE}>All</option>
                        <option value="student" style={OPTION_STYLE}>Students</option>
                        <option value="teacher" style={OPTION_STYLE}>Teachers</option>
                        <option value="parent" style={OPTION_STYLE}>Parents</option>
                      </select>
                    </div>

                    {role !== 'all' && (
  <div>
                      <label className="text-white/70 text-sm block mb-1">
                        Notification To *
                      </label>

                      <select
                        value={target}
                        onChange={(e) =>
                          changeTargetType(e.target.value as TargetType)
                        }
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                      >
                        {role === 'student' && (
                          <>
                            <option value="all" style={OPTION_STYLE}>All Students</option>
                            <option value="class" style={OPTION_STYLE}>Class Wise</option>
                            <option value="section" style={OPTION_STYLE}>Section Wise</option>
                            <option value="selected" style={OPTION_STYLE}>Selected Students</option>
                          </>
                        )}

                        {role === 'teacher' && (
                          <>
                            <option value="all" style={OPTION_STYLE}>All Teachers</option>
                            <option value="class_teacher" style={OPTION_STYLE}>Class Teachers</option>
                            <option value="subject" style={OPTION_STYLE}>Subject Teachers</option>
                          </>
                        )}

                        {role === 'parent' && (
                          <>
                            <option value="all" style={OPTION_STYLE}>All Parents</option>
                            <option value="student_parent" style={OPTION_STYLE}>
                              Particular Student's Parents
                            </option>
                          </>
                        )}
                      </select>
                      </div>
)}

                    {lookupLoading && (
                      <p className="text-xs text-blue-200">
                        Loading recipient data...
                      </p>
                    )}

                    {/* Student class selector */}
                    {role === 'student' &&
                      ['class', 'section', 'selected'].includes(target) && (
                      <div>
                        <label className="text-white/70 text-sm block mb-1">
                          Select Class *
                        </label>

                        <select
                          value={details.class_id || ''}
                          onChange={(e) => changeTargetClass(e.target.value)}
                          className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                        >
                          <option value="" style={OPTION_STYLE}>Select Class</option>

                          {classes.map((cls) =>
                            (cls.class_ids || [cls.class_id]).map((classId: any) => (
                              <option
                                key={classId}
                                value={classId}
                                style={OPTION_STYLE}
                              >
                                {cls.class_name}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    )}

                    {/* Student section selector */}
                    {role === 'student' &&
                      ['section', 'selected'].includes(target) && (
                      <div>
                        <label className="text-white/70 text-sm block mb-1">
                          Select Section
                        </label>

                        <select
                          value={details.section || ''}
                          onChange={(e) => changeTargetSection(e.target.value)}
                          disabled={!details.class_id}
                          className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white disabled:opacity-50"
                        >
                          <option value="" style={OPTION_STYLE}>All Sections</option>

                          {sections.map((section: any) => (
                            <option
                              key={section}
                              value={section}
                              style={OPTION_STYLE}
                            >
                              {section}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Selected Students */}
                    {role === 'student' && target === 'selected' && (
                      <div className="space-y-3">
                        <label className="text-white/70 text-sm block">
                          Search Student by Name / Roll No / Admission No
                        </label>

                        <input
                          type="text"
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          placeholder="Search student..."
                          disabled={!details.class_id}
                          className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 disabled:opacity-50"
                        />

                        <div className="max-h-48 overflow-y-auto rounded-xl border border-white/10">
                          {!details.class_id ? (
                            <p className="p-3 text-white/50 text-sm">
                              Select a class first.
                            </p>
                          ) : filteredStudents.length === 0 ? (
                            <p className="p-3 text-white/50 text-sm">
                              No students found.
                            </p>
                          ) : (
                            filteredStudents.map((student) => {
                              const studentId = String(student.student_id);
                              const admissionNo = String(student.admission_no || '-');

                              const checked = selectedStudents.some(
                                (id) => String(id) === studentId
                              );

                              return (
                                <label
                                  key={studentId}
                                  className="flex items-center gap-3 p-3 border-b border-white/10 hover:bg-white/5 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleStudent(student)}
                                  />

                                  <span className="text-white text-sm">
                                    {student.full_name}
                                    <span className="block text-white/50 text-xs">
                                      Roll: {student.roll_no || '-'} · Admission: {admissionNo}
                                    </span>
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>

                        <p className="text-sm text-blue-200">
                          Selected Students: {selectedStudents.length}
                        </p>
                      </div>
                    )}

                    {/* Teacher subject */}
                    {role === 'teacher' && target === 'subject' && (
                      <div>
                        <label className="text-white/70 text-sm block mb-1">
                          Select Subject *
                        </label>

                        <select
                          value={details.subject_name || ''}
                          onChange={(e) => updateSubject(e.target.value)}
                          className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                        >
                          <option value="" style={OPTION_STYLE}>Select Subject</option>

                          {subjects.map((subject) => (
                            <option
                              key={subject.subject_name}
                              value={subject.subject_name}
                              style={OPTION_STYLE}
                            >
                              {subject.subject_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Parent student selection */}
                    {role === 'parent' && target === 'student_parent' && (
                      <>
                        <div>
                          <label className="text-white/70 text-sm block mb-1">
                            Select Class *
                          </label>

                          <select
                            value={details.class_id || ''}
                            onChange={(e) => changeTargetClass(e.target.value)}
                            className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                          >
                            <option value="" style={OPTION_STYLE}>Select Class</option>

                            {classes.map((cls) => (
                              <option
                                key={cls.class_id}
                                value={cls.class_id}
                                style={OPTION_STYLE}
                              >
                                {cls.class_name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-white/70 text-sm block mb-1">
                            Select Section
                          </label>

                          <select
                            value={details.section || ''}
                            onChange={(e) => changeTargetSection(e.target.value)}
                            disabled={!details.class_id}
                            className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white disabled:opacity-50"
                          >
                            <option value="" style={OPTION_STYLE}>Select Section</option>

                            {sections.map((section: any) => (
                              <option
                                key={section}
                                value={section}
                                style={OPTION_STYLE}
                              >
                                {section}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-white/70 text-sm block mb-1">
                            Select Student *
                          </label>

                          <select
                            value={details.student_id || ''}
                            onChange={(e) => {
                              setFormData((prev) => ({
                                ...prev,
                                target_details: {
                                  ...prev.target_details,
                                  student_id: e.target.value,
                                },
                              }));
                            }}
                            disabled={!details.class_id}
                            className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white disabled:opacity-50"
                          >
                            <option value="" style={OPTION_STYLE}>
                              Select Student
                            </option>

                          {Array.from(
  new Map(
    parentStudents
      .filter(
        (student) =>
          student.student_id !== null &&
          student.student_id !== undefined &&
          String(student.student_id).trim() !== ""
      )
      .map((student) => [String(student.student_id), student])
  ).values()
).map((student) => (
  <option
    key={String(student.student_id)}
    value={student.student_id}
    style={OPTION_STYLE}
  >
    {student.full_name} - {student.admission_no}
  </option>
))}
                          </select>
                        </div>
                      </>
                    )}

                    {/* Recipient explanation */}
                    <div className="rounded-lg bg-blue-500/10 p-3 text-sm text-blue-200">
                      {role === 'student' && target === 'all' &&
                        'This notice will be sent to all active students.'}
                      {role === 'student' && target === 'class' &&
                        'This notice will be sent to all active students in the selected class.'}
                      {role === 'student' && target === 'section' &&
                        'This notice will be sent to all active students in the selected class and section.'}
                      {role === 'student' && target === 'selected' &&
                        'This notice will be sent only to the selected students.'}
                      {role === 'teacher' && target === 'all' &&
                        'This notice will be sent to all active teachers.'}
                      {role === 'teacher' && target === 'class_teacher' &&
                        'This notice will be sent to all active class teachers.'}
                      {role === 'teacher' && target === 'subject' &&
                        'This notice will be sent to teachers assigned to the selected subject.'}
                      {role === 'parent' && target === 'all' &&
                        'This notice will be sent to all active parents.'}
                      {role === 'parent' && target === 'student_parent' &&
                        'This notice will be sent to the parents mapped to the selected student.'}
                    </div>
                  </div>
                )}

                {/* Title */}
                <div>
                  <label className="text-white/70 text-sm block mb-1">
                    Title *
                  </label>

                  <input
                    type="text"
                    placeholder={`Enter ${modalFor} title`}
                    value={formData.title}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40"
                  />
                </div>

                {/* Message */}
                <div>
                  <label className="text-white/70 text-sm block mb-1">
                    Message *
                  </label>

                  <textarea
                    placeholder={`Enter ${modalFor} message`}
                    value={formData.message}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        message: e.target.value,
                      }))
                    }
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 min-h-[100px]"
                  />
                </div>

                {/* Date */}
                <div>
                  <label className="text-white/70 text-sm block mb-1">
                    Date *
                  </label>

                  <input
                    type="date"
                    value={formData.date}
                  min={modalFor === 'notice' ? getTodayDate() : undefined}
                  max={modalFor === 'notice' ? getTodayDate() : undefined}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        date: e.target.value,
                      }))
                    }
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                  />
                </div>

                {/* Event type */}
                {modalFor === 'event' && (
                  <div>
                    <label className="text-white/70 text-sm block mb-1">
                      Type
                    </label>

                    <select
                      value={formData.type}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          type: e.target.value,
                        }))
                      }
                      className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                    >
                      <option value="event" style={OPTION_STYLE}>Event</option>
                      <option value="tour" style={OPTION_STYLE}>Tour</option>
                      <option value="function" style={OPTION_STYLE}>Function</option>
                      <option value="workshop" style={OPTION_STYLE}>Workshop</option>
                      <option value="other" style={OPTION_STYLE}>Other</option>
                    </select>
                  </div>
                )}

                {/* Applicable Class for events */}
                {modalFor === 'event' && (
                  <div>
                    <label className="text-white/70 text-sm block mb-1">
                      Applicable Class
                    </label>

                    <select
                      value={formData.applicable_class}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          applicable_class: e.target.value,
                        }))
                      }
                      className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white"
                    >
                      <option value="all" style={OPTION_STYLE}>All Classes</option>

                      {classes.map((cls) => (
                        <option
                          key={cls.class_id}
                          value={cls.class_id}
                          style={OPTION_STYLE}
                        >
                          {cls.class_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Buttons */}
              <div className="flex flex-col sm:flex-row gap-3 mt-6">
                <button
                  onClick={handleAdd}
                  className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700"
                >
                  {modalType === 'add'
                    ? `Add ${modalFor === 'notice' ? 'Notice' : 'Event'}`
                    : 'Save Changes'}
                </button>

                <button
                  onClick={() => {
                    setIsModalOpen(false);
                    resetForm();
                  }}
                  className="flex-1 py-3 bg-white/10 text-white rounded-xl font-semibold hover:bg-white/20"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmModal
        isOpen={!!deleteTarget}
        title={`Delete ${deleteTarget?.type === 'notice' ? 'Notice' : 'Event'}?`}
        message={`Are you sure you want to delete this ${deleteTarget?.type === 'notice' ? 'notice' : 'event'}? This action cannot be undone.`}
        confirmText="Yes, Delete"
        cancelText="Cancel"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <NotificationViewModal
        isOpen={!!viewItem}
        notification={viewItem}
        onClose={() => setViewItem(null)}
      />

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