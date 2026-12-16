'use client';

import { useState, useEffect } from 'react';
import {
  Bell, Calendar, Plus, Search, Edit2, Trash2,
  X, Megaphone, CalendarPlus, Eye
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ConfirmModal from '../../../components/ConfirmModal';
import AlertModal from '../../../components/AlertModal';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || '/admin/api';

const OPTION_STYLE = { color: '#111827', backgroundColor: '#ffffff' };

type TargetDetails = {
  student_id?: string | number;
  student_ids?: Array<string | number>;
  class_id?: string | number;
  section?: string;
  teacher_id?: string | number;
  subject_name?: string;
  parent_id?: string | number;
  parent_ids?: Array<string | number>;
  admission_no?: string;
};

type RecipientRole = 'all' | 'student' | 'teacher' | 'parent';
type TargetDetailScalarKey = 'student_id' | 'class_id' | 'section' | 'teacher_id' | 'subject_name' | 'parent_id' | 'admission_no';
type NoticeForm = {
  title: string; message: string; date: string; applicable_class: string; type: string;
  recipient_role: RecipientRole; target_type: string; target_details: TargetDetails;
};
type RecipientStudent = { student_id: string | number; admission_no?: string; full_name: string; class_id?: string | number; section?: string };
type RecipientTeacher = { teacher_id: string | number; full_name: string; subject_name?: string };
type RecipientClass = { class_id: string | number; class_name: string; class_ids?: Array<string | number>; sections?: string[] };
type RecipientSubject = { subject_name: string };
type RecipientParent = { parent_id: string | number; full_name: string; email?: string; phone?: string };
type RecipientItem = { id: string | number; title?: string; message?: string; date?: string; applicable_class?: string; type?: string; status?: string; recipient_role?: RecipientRole; target_type?: string; target_details?: TargetDetails };
type DeleteTarget = { id: string | number; type: 'notice' | 'event' } | null;


export default function OthersPage() {
  const [notifications, setNotifications] = useState<RecipientItem[]>([]);
  const [events, setEvents] = useState<RecipientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('notifications');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState('add');
  const [modalFor, setModalFor] = useState('notice');
  const [selectedItem, setSelectedItem] = useState<RecipientItem | null>(null);
  const [validationError, setValidationError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [alertState, setAlertState] = useState({ isOpen: false, title: '', message: '', variant: 'error' });

  const showAlert = (message: string, variant = 'error', title = 'Error') =>
    setAlertState({ isOpen: true, title, message, variant });
  const closeAlert = () =>
    setAlertState({ isOpen: false, title: '', message: '', variant: 'error' });

  const [formData, setFormData] = useState<NoticeForm>({
    title: '',
    message: '',
    date: '',
    applicable_class: 'all',
    type: 'event',
    recipient_role: 'student',
    target_type: 'all',
    target_details: {},
  });
  const [recipientData, setRecipientData] = useState<{ students: RecipientStudent[]; teachers: RecipientTeacher[]; classes: RecipientClass[]; subjects: RecipientSubject[]; parents: RecipientParent[] }>({ students: [], teachers: [], classes: [], subjects: [], parents: [] });
  const [sections, setSections] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState('');

  useEffect(() => {
    fetchNotifications();
    loadRecipientData();
  }, []);

  const fetchNotifications = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/notices`);
      if (!response.ok) {
        console.error('Notices API returned:', response.status);
        setNotifications([]);
        return;
      }
      const data = await response.json();
      setNotifications(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching notices:', error);
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchEvents = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/events`);
      if (!response.ok) {
        console.error('Events API returned:', response.status);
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
    try {
      const endpoints = ['students', 'teachers', 'classes', 'subjects', 'notices?lookup=parents'];
      const responses = await Promise.all(endpoints.map((name) => fetch(`${API_BASE_URL}/${name}`)));
      const values = await Promise.all(responses.map(async (response) => response.ok ? response.json() : []));
      setRecipientData({
        students: Array.isArray(values[0]) ? values[0] : [],
        teachers: Array.isArray(values[1]) ? values[1] : [],
        classes: Array.isArray(values[2]) ? values[2] : [],
        subjects: Array.isArray(values[3]) ? values[3] : [],
        parents: Array.isArray(values[4]) ? values[4] : [],
      });
    } catch (error) {
      console.error('Unable to load notification recipient options:', error);
    }
  };

  const loadSections = (classId: string | number) => {
    if (!classId) { setSections([]); return; }
    const selectedClass = recipientData.classes.find((item) => String(item.class_id) === String(classId) || item.class_ids?.some((id) => String(id) === String(classId)));
    setSections(Array.isArray(selectedClass?.sections) ? selectedClass.sections : []);
  };

  const changeRecipientRole = (role: RecipientRole) => {
    setFormData((prev) => ({ ...prev, recipient_role: role, target_type: 'all', target_details: {}, applicable_class: 'all' }));
    setSections([]);
    setStudentSearch('');
  };

  const changeTargetType = (target: string) => {
    setFormData((prev) => ({ ...prev, target_type: target, target_details: {}, applicable_class: 'all' }));
    setSections([]);
    setStudentSearch('');
  };

  const updateTargetDetails = (key: TargetDetailScalarKey, value: string | number) => {
    setFormData((prev) => ({ ...prev, target_details: { ...prev.target_details, [key]: value } }));
  };

  const toggleTargetStudent = (studentId: string | number) => {
    setFormData((prev) => {
      const current = prev.target_details.student_ids || [];
      const exists = current.some((id) => String(id) === String(studentId));
      return { ...prev, target_details: { ...prev.target_details, student_ids: exists ? current.filter((id) => String(id) !== String(studentId)) : [...current, studentId] } };
    });
  };

  const getTargetOptions = (role: string): { value: string; label: string }[] => ({
    all: [{ value: 'all', label: 'All' }],
   student: [
  { value: 'all', label: 'All Students' },
  { value: 'class', label: 'Class Wise' },
  { value: 'section', label: 'Section Wise' },
  { value: 'selected', label: 'Selected Students' }
],
teacher: [
  { value: 'all', label: 'All Teachers' },
  { value: 'individual', label: 'Individual Teacher' },
  { value: 'subject', label: 'Subject Teachers' },
  { value: 'class_teacher', label: 'Class Teachers' }
],
parent: [
  { value: 'all', label: 'All Parents' },
  { value: 'student_parent', label: "Particular Student's Parents" }
],
  } as Record<string, { value: string; label: string }[]>)[role] || [{ value: 'all', label: 'All' }];

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = String(d.getDate()).padStart(2, '0');
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
    } catch {
      return dateStr;
    }
  };

  const getTodayDate = () => {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  };

  const validateForm = () => {
    if (!formData.title.trim()) { setValidationError('Title is required'); return false; }
    if (!formData.message.trim()) { setValidationError('Message is required'); return false; }
    if (!formData.date) { setValidationError('Date is required'); return false; }

    if (formData.date !== getTodayDate()) {
      setValidationError('Only today date is allowed');
      return false;
    }
    if (modalFor === 'notice') {
      const d = formData.target_details || {};

      if (formData.recipient_role === 'student' && ['class', 'section', 'selected'].includes(formData.target_type) && !d.class_id) { setValidationError('Please select a class'); return false; }
      
      if (formData.recipient_role === 'student' && formData.target_type === 'selected' && !(d.student_ids || []).length) { setValidationError('Please select at least one student'); return false; }
      if (formData.recipient_role === 'teacher' && formData.target_type === 'individual' && !d.teacher_id) { setValidationError('Please select a teacher'); return false; }
      
      if (formData.recipient_role === 'teacher' && formData.target_type === 'subject' && !d.subject_name) { setValidationError('Please select a subject'); return false; }
      if (formData.recipient_role === 'parent' && formData.target_type === 'student_parent' && !d.class_id) { setValidationError('Please select a class'); return false; }
      if (formData.recipient_role === 'parent' && formData.target_type === 'student_parent' && !d.student_id) { setValidationError('Please select a student'); return false; }
    }
    setValidationError('');
    return true;
  };

  const handleAdd = async () => {
    if (!validateForm()) return;
    const apiEndpoint = modalFor === 'notice' ? 'notices' : 'events';
    const payload : any = {
      title: formData.title,
      message: formData.message,
      date: formData.date,
      applicable_class: formData.applicable_class,
    };
    if (modalType === 'modify' && selectedItem && selectedItem.id) {
      payload.id = selectedItem.id;
    }
    if (modalFor === 'event') {
      payload.type = formData.type || 'event';
    } else {
      payload.recipient_role = formData.recipient_role;
      payload.target_type = formData.target_type;
      payload.target_details = formData.target_details || {};
    }
    try {
      const response = await fetch(`${API_BASE_URL}/${apiEndpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        if (modalFor === 'notice') fetchNotifications();
        else fetchEvents();
        setIsModalOpen(false);
        resetForm();
      } else {
        const error = await response.json();
        showAlert(error.error || `Failed to save ${modalFor}`, 'error', 'Save Failed');
      }
    } catch (error) {
      console.error(`Error saving ${modalFor}:`, error);
      showAlert('A network error occurred.', 'error', 'Network Error');
    }
  };

  //  Status toggle same pattern as students/teachers
  const handleToggleStatus = async (item: RecipientItem) => {
    const isNotice = activeTab === 'notifications';
    const itemType = isNotice ? 'notice' : 'event';
    const apiEndpoint = isNotice ? 'notices' : 'events';
    const currentStatus = item.status || 'Active';
    const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active';

    // Optimistic update
    const updateList = (list: RecipientItem[]) =>
      list.map((it: RecipientItem) =>
        it.id === item.id ? { ...it, status: newStatus } : it
      );
    if (isNotice) setNotifications((prev) => updateList(prev));
    else setEvents((prev) => updateList(prev));

    try {
      const response = await fetch(`${API_BASE_URL}/${apiEndpoint}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, status: newStatus }),
      });
      if (!response.ok) {
        // Revert
        const revert = (list: RecipientItem[]) =>
          list.map((it: RecipientItem) =>
            it.id === item.id ? { ...it, status: currentStatus } : it
          );
        if (isNotice) setNotifications((prev) => revert(prev));
        else setEvents((prev) => revert(prev));
        const err = await response.json();
        showAlert(err.error || `Failed to update ${itemType} status`, 'error', 'Update Failed');
        return;
      }
      // Refresh from server to confirm
      if (isNotice) fetchNotifications();
      else fetchEvents();
    } catch (error) {
      console.error(`Toggle ${itemType} error:`, error);
      const revert = (list: RecipientItem[]) =>
        list.map((it: RecipientItem) =>
          it.id === item.id ? { ...it, status: currentStatus } : it
        );
      if (isNotice) setNotifications((prev) => revert(prev));
      else setEvents((prev) => revert(prev));
      showAlert('Network error. Please try again.', 'error', 'Network Error');
    }
  };

  const handleDelete = (id: string | number, type: 'notice' | 'event') => {
    setDeleteTarget({ id, type });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { id, type } = deleteTarget;
    try {
      const apiEndpoint = type === 'notice' ? 'notices' : 'events';
      const response = await fetch(`${API_BASE_URL}/${apiEndpoint}?id=${id}`, { method: 'DELETE' });
      if (response.ok) {
        if (type === 'notice') fetchNotifications();
        else fetchEvents();
      } else {
        showAlert(`Failed to delete ${type}`, 'error', 'Delete Failed');
      }
    } catch (error) {
      console.error(`Error deleting ${type}:`, error);
      showAlert('An error occurred while deleting.', 'error', 'Error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const resetForm = () => {
    setFormData({
      title: '',
      message: '',
      date: getTodayDate(),
      applicable_class: 'all',
      type: 'event',
      recipient_role: 'student',
      target_type: 'all',
      target_details: {},
    });
    setSelectedItem(null);
    setValidationError('');
  };

  const openModal = (type: 'add' | 'modify' | 'view', item: RecipientItem | null = null, forType: 'notice' | 'event' = 'notice') => {
    setModalType(type);
    setModalFor(forType);
    setValidationError('');
    if (type === 'add') {
      resetForm();
    } else if ((type === 'modify' || type === 'view') && item) {
      setSelectedItem(item);
      setFormData({
        title: item.title || '',
        message: item.message || '',
        date: item.date ? String(item.date).split('T')[0] : getTodayDate(),
        applicable_class: item.applicable_class || 'all',
        type: item.type || 'event',
        recipient_role: item.recipient_role || 'student',
        target_type: item.target_type || 'all',
        target_details: item.target_details || {},
      });
      if (item.target_details?.class_id) loadSections(item.target_details.class_id);
    }
    setIsModalOpen(true);
  };

  const filteredNotifications = Array.isArray(notifications)
    ? notifications.filter((n) => {
        const term = searchTerm.toLowerCase();
        return (
          (n.title || '').toLowerCase().includes(term) ||
          (n.message || '').toLowerCase().includes(term)
        );
      })
    : [];

  const filteredEvents = Array.isArray(events)
    ? events.filter((e) => {
        const term = searchTerm.toLowerCase();
        return (
          (e.title || '').toLowerCase().includes(term) ||
          (e.message || '').toLowerCase().includes(term)
        );
      })
    : [];

  const currentData = activeTab === 'notifications' ? filteredNotifications : filteredEvents;
  const isDataEmpty = currentData.length === 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-6">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2 flex items-center gap-2 sm:gap-3">
            <Megaphone className="w-6 h-6 sm:w-8 sm:h-8 text-blue-400 flex-shrink-0" />
            <span className="truncate">Communication & Events</span>
          </h1>
          <p className="text-white/60 text-sm sm:text-base">Manage notifications, tours, and school functions</p>
        </div>

        <div className="flex flex-wrap gap-2 sm:gap-4 mb-4 sm:mb-6">
          <button
            onClick={() => setActiveTab('notifications')}
            className={`flex-1 sm:flex-initial px-3 sm:px-6 py-2.5 rounded-xl font-semibold transition text-sm sm:text-base ${
              activeTab === 'notifications'
                ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-lg'
                : 'bg-white/10 text-white/60 hover:text-white hover:bg-white/20'
            }`}
          >
            <Bell className="inline w-4 h-4 mr-1 sm:mr-2" />
            Notifications ({notifications.length})
          </button>
        </div>

        <div className="mb-4 sm:mb-6">
          {activeTab === 'notifications' ? (
            <button
              onClick={() => openModal('add', null, 'notice')}
              className="w-full sm:w-auto px-5 sm:px-6 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-semibold flex items-center justify-center gap-2 hover:shadow-lg transition"
            >
              <Plus size={18} /> Add Notice
            </button>
          ) : (
            <button
              onClick={() => openModal('add', null, 'event')}
              className="w-full sm:w-auto px-5 sm:px-6 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-semibold flex items-center justify-center gap-2 hover:shadow-lg transition"
            >
              <CalendarPlus size={18} /> Add Event
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 mb-6">
          <div className="flex-1 sm:min-w-[200px] relative">
            <input
              type="text"
              placeholder={`Search ${activeTab}...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:border-white/40 pr-10"
            />
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 w-5 h-5" />
          </div>
        </div>

        <div className="bg-white/5 rounded-2xl overflow-hidden border border-white/10">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-white/10">
                <tr>
                  <th className="px-3 sm:px-4 py-3 text-left text-white text-xs sm:text-sm font-medium">Title</th>
                  <th className="hidden md:table-cell px-3 sm:px-4 py-3 text-left text-white text-xs sm:text-sm font-medium">Message</th>
                  <th className="px-3 sm:px-4 py-3 text-left text-white text-xs sm:text-sm font-medium">Date</th>
                  <th className="hidden sm:table-cell px-3 sm:px-4 py-3 text-left text-white text-xs sm:text-sm font-medium">Applicable For</th>
                  <th className="px-3 sm:px-4 py-3 text-left text-white text-xs sm:text-sm font-medium">Status</th>
                  <th className="px-3 sm:px-4 py-3 text-left text-white text-xs sm:text-sm font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {loading ? (
                  <tr><td colSpan={6} className="text-center py-8 text-white/60">Loading...</td></tr>
                ) : isDataEmpty ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-white/60">
                      {searchTerm ? `No ${activeTab} match your search` : `No ${activeTab} found`}
                    </td>
                  </tr>
                ) : (
                  currentData.map((item, idx) => {
                    const isActive = (item.status || 'Active') === 'Active';
                    return (
                    <tr key={item.id || idx} className="border-t border-white/10 hover:bg-white/5">
                      <td className="px-3 sm:px-4 py-3 text-white text-xs sm:text-sm font-medium">
                        <div>{item.title || '-'}</div>
                        <div className="md:hidden text-white/60 text-xs mt-1 line-clamp-2">{item.message || ''}</div>
                      </td>
                      <td className="hidden md:table-cell px-3 sm:px-4 py-3 text-white/80 text-xs sm:text-sm max-w-xs truncate">{item.message || '-'}</td>
                      <td className="px-3 sm:px-4 py-3 text-white/80 text-xs sm:text-sm whitespace-nowrap">{formatDate(item.date)}</td>
                      <td className="hidden sm:table-cell px-3 sm:px-4 py-3 text-white/80 text-xs sm:text-sm">
                        <div className="font-medium capitalize">{item.recipient_role || 'All Users'}</div>
                        <div className="text-white/60 text-xs mt-1">
                          {(() => {
                            const role = item.recipient_role || 'all';
                            const target = item.target_type || 'all';
                            const details = item.target_details || {};
                            if (role === 'all') return 'All Users';
                            if (target === 'all') return role === 'parent' ? 'All Parents' : role === 'teacher' ? 'All Teachers' : 'All Students';
                            if (target === 'class_teacher') return 'All Class Teachers';
                            if (target === 'subject') return `Subject Teachers - ${details.subject_name || 'Selected Subject'}`;
                            if (target === 'student_parent') return 'Parents of Selected Student';
                            if (target === 'individual') return role === 'parent' ? 'Selected Parent' : role === 'teacher' ? 'Selected Teacher' : 'Selected Student';
                            if (target === 'class' || target === 'section') return `${item.applicable_class && item.applicable_class !== 'all' ? item.applicable_class : 'Selected Class'}${details.section && details.section !== 'all' ? ` - ${details.section}` : ''}`;
                            if (target === 'selected') return 'Selected Students';
                            return target.replace(/_/g, ' ');
                          })()}
                        </div>
                      </td>
                      <td className="px-3 sm:px-4 py-3">
                        {/* âœ… Toggle button â€” same UX as students/teachers */}
                        <button
                          onClick={() => handleToggleStatus(item)}
                          className={`px-2 sm:px-3 py-1 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                            isActive
                              ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                              : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                          }`}
                        >
                          {isActive ? ' Active' : ' Inactive'}
                        </button>
                      </td>
                      <td className="px-3 sm:px-4 py-3">
                        <div className="flex gap-1.5 sm:gap-2">
                          <button
                            onClick={() => openModal('view', item, activeTab === 'notifications' ? 'notice' : 'event')}
                            title="View"
                            className="p-1.5 rounded-lg bg-white/10 text-white/70 hover:bg-white/20 transition"
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            onClick={() => openModal('modify', item, activeTab === 'notifications' ? 'notice' : 'event')}
                            className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition"
                          >
                            <Edit2 size={16} />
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

      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-3 sm:p-4"
            onClick={() => setIsModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl p-4 sm:p-8 w-full max-w-lg border border-white/20 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between mb-4 sm:mb-6">
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {modalType === 'view'
                    ? 'Notification Details'
                    : modalType === 'add'
                      ? `Add New ${modalFor === 'notice' ? 'Notice' : 'Event'}`
                      : `Modify ${modalFor === 'notice' ? 'Notice' : 'Event'}`}
                </h2>
                <button
                  onClick={() => { setIsModalOpen(false); resetForm(); }}
                  className="text-white/40 hover:text-white"
                >
                 
                </button>
              </div>

              {modalType === 'view' ? (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-2xl font-bold text-white mb-2">
                      {formData.title || '-'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-4 text-sm text-white/60">
                      <span className="flex items-center gap-2">
                        <Calendar size={15} />
                        {formatDate(formData.date)}
                      </span>
                      <span className="flex items-center gap-2">
                        <Bell size={15} />
                        {modalFor === 'event'
                          ? (formData.applicable_class === 'all'
                              ? 'All Classes'
                              : `Class ${formData.applicable_class}`)
                          : (formData.target_type === 'all'
                              ? 'All Classes'
                              : `${formData.recipient_role} - ${formData.target_type}`)}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/5 p-5">
                    <p className="text-white/90 text-base leading-relaxed whitespace-pre-wrap break-words">
                      {formData.message || '-'}
                    </p>
                  </div>

                  <div className="text-sm text-white/60">
                    Status: <span className="text-white">{selectedItem?.status || 'Active'}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="w-full py-3 bg-white/10 text-white rounded-xl font-semibold hover:bg-white/20 transition"
                  >
                    Close
                  </button>
                </div>
              ) : (
                <>
              {validationError && (
                <div className="bg-red-500/20 border border-red-500/50 rounded-xl p-3 text-red-400 text-sm text-center mb-4">
                  {validationError}
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="text-white/70 text-sm block mb-1">Title *</label>
                  <input
                    type="text"
                    placeholder={`Enter ${modalFor} title`}
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:border-white/40"
                  />
                </div>
                <div>
                  <label className="text-white/70 text-sm block mb-1">Message *</label>
                  <textarea
                    placeholder={`Enter ${modalFor} message`}
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/40 focus:outline-none focus:border-white/40 min-h-[100px]"
                  />
                </div>
                <div>
                  <label className="text-white/70 text-sm block mb-1">Date</label>
                  <input
                    type="date"
                    value={formData.date}
                    min={getTodayDate()}
                    max={getTodayDate()}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white focus:outline-none focus:border-white/40"
                  />
                </div>
                {modalFor === 'event' && (
                  <div>
                    <label className="text-white/70 text-sm block mb-1">Type</label>
                    <select
                      value={formData.type}
                      onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                      className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white focus:outline-none focus:border-white/40"
                    >
                      <option value="event"     style={OPTION_STYLE}>Event</option>
                      <option value="tour"      style={OPTION_STYLE}>Tour</option>
                      <option value="function"  style={OPTION_STYLE}>Function</option>
                      <option value="workshop"  style={OPTION_STYLE}>Workshop</option>
                      <option value="other"     style={OPTION_STYLE}>Other</option>
                    </select>
                  </div>
                )}
                {modalFor === 'notice' && (
                  <div className="space-y-4 rounded-xl border border-blue-400/30 bg-blue-500/10 p-4">
                    <h3 className="text-white font-semibold">Recipient Targeting</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-white/70 text-sm block mb-1">Recipient Role</label>
                        <select value={formData.recipient_role} onChange={(e) => changeRecipientRole(e.target.value as RecipientRole)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="all" style={OPTION_STYLE}>All</option><option value="student" style={OPTION_STYLE}>Students</option><option value="teacher" style={OPTION_STYLE}>Teachers</option><option value="parent" style={OPTION_STYLE}>Parents</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-white/70 text-sm block mb-1">Target</label>
                        <select value={formData.target_type} onChange={(e) => changeTargetType(e.target.value)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          {getTargetOptions(formData.recipient_role).map((option) => <option key={option.value} value={option.value} style={OPTION_STYLE}>{option.label}</option>)}
                        </select>
                      </div>
                    </div>
                    {formData.recipient_role === 'student' && ['class', 'section', 'selected'].includes(formData.target_type) && (
                      <div>
                        <label className="text-white/70 text-sm block mb-1">Class</label>
                        <select value={formData.target_details.class_id || ''} onChange={(e) => { const classId = e.target.value; setFormData((prev) => ({ ...prev, applicable_class: classId || 'all', target_details: { ...prev.target_details, class_id: classId, section: 'all', student_ids: [], student_id: undefined } })); loadSections(classId); }} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="" style={OPTION_STYLE}>Select Class</option>{recipientData.classes.map((c) => <option key={c.class_id} value={c.class_id} style={OPTION_STYLE}>{c.class_name}</option>)}
                        </select>
                      </div>
                    )}
                    {formData.recipient_role === 'student' && formData.target_type === 'section' && (
                      <div>
                        <label className="text-white/70 text-sm block mb-1">Section</label>
                        <select value={formData.target_details.section || 'all'} onChange={(e) => updateTargetDetails('section', e.target.value)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="all" style={OPTION_STYLE}>All Sections</option>
                          {sections.map((section) => <option key={section} value={section} style={OPTION_STYLE}>{section}</option>)}
                        </select>
                      </div>
                    )}
                    {formData.recipient_role === 'student' && formData.target_type === 'selected' && (
                      <div className="space-y-2">
                        <label className="text-white/70 text-sm block">Section</label>
                        <select value={formData.target_details.section || 'all'} onChange={(e) => updateTargetDetails('section', e.target.value)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="all" style={OPTION_STYLE}>All Sections</option>
                          {sections.map((section) => <option key={section} value={section} style={OPTION_STYLE}>{section}</option>)}
                        </select>
                        <input value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} placeholder="Search students by name / admission no." className="w-full px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-white placeholder-white/40" />
                        <div className="max-h-40 overflow-y-auto space-y-1">
                          {recipientData.students.filter((st) => String(st.class_id) === String(formData.target_details.class_id) && (formData.target_details.section === 'all' || !formData.target_details.section || String(st.section) === String(formData.target_details.section)) && (!studentSearch || `${st.full_name} ${st.admission_no}`.toLowerCase().includes(studentSearch.toLowerCase()))).map((st) => <label key={st.student_id} className="flex items-center gap-2 text-sm text-white/80 p-2 rounded hover:bg-white/10"><input type="checkbox" checked={(formData.target_details.student_ids || []).some((id) => String(id) === String(st.student_id))} onChange={() => toggleTargetStudent(st.student_id)} />{st.full_name} ({st.admission_no})</label>)}
                        </div>
                      </div>
                    )}
                    {formData.recipient_role === 'teacher' && formData.target_type === 'individual' && <div><label className="text-white/70 text-sm block mb-1">Teacher</label><select value={formData.target_details.teacher_id || ''} onChange={(e) => updateTargetDetails('teacher_id', e.target.value)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white"><option value="" style={OPTION_STYLE}>Select Teacher</option>{recipientData.teachers.map((t) => <option key={t.teacher_id} value={t.teacher_id} style={OPTION_STYLE}>{t.full_name}</option>)}</select></div>}
                    {formData.recipient_role === 'teacher' && formData.target_type === 'subject' && <div><label className="text-white/70 text-sm block mb-1">Subject</label><select value={formData.target_details.subject_name || ''} onChange={(e) => updateTargetDetails('subject_name', e.target.value)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white"><option value="" style={OPTION_STYLE}>Select Subject</option>{recipientData.subjects.map((sub) => <option key={sub.subject_name} value={sub.subject_name} style={OPTION_STYLE}>{sub.subject_name}</option>)}</select></div>}
                    {formData.recipient_role === 'parent' && formData.target_type === 'student_parent' && (
                      <div className="space-y-3">
                        <label className="text-white/70 text-sm block">Class</label>
                        <select value={formData.target_details.class_id || ''} onChange={(e) => { updateTargetDetails('class_id', e.target.value); updateTargetDetails('section', 'all'); updateTargetDetails('student_id', ''); loadSections(e.target.value); }} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="" style={OPTION_STYLE}>Select Class</option>
                          {recipientData.classes.map((c) => <option key={c.class_id} value={c.class_id} style={OPTION_STYLE}>{c.class_name}</option>)}
                        </select>
                        <label className="text-white/70 text-sm block">Section</label>
                        <select value={formData.target_details.section || 'all'} onChange={(e) => { updateTargetDetails('section', e.target.value); updateTargetDetails('student_id', ''); }} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="all" style={OPTION_STYLE}>All Sections</option>
                          {sections.map((section) => <option key={section} value={section} style={OPTION_STYLE}>{section}</option>)}
                        </select>
                        <label className="text-white/70 text-sm block">Student</label>
                        <select value={formData.target_details.student_id || ''} onChange={(e) => updateTargetDetails('student_id', e.target.value)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="" style={OPTION_STYLE}>Select Student</option>
                          {recipientData.students.filter((st) => String(st.class_id) === String(formData.target_details.class_id) && (formData.target_details.section === 'all' || !formData.target_details.section || String(st.section) === String(formData.target_details.section))).map((st) => <option key={st.student_id} value={st.student_id} style={OPTION_STYLE}>{st.full_name} ({st.admission_no})</option>)}
                        </select>
                      </div>
                    )}
                    {formData.recipient_role === 'teacher' && formData.target_type === 'class_teacher' && (
                      <div className="space-y-3">
                        <label className="text-white/70 text-sm block">Class</label>
                        <select value={formData.target_details.class_id || 'all'} onChange={(e) => { updateTargetDetails('class_id', e.target.value); updateTargetDetails('section', 'all'); loadSections(e.target.value === 'all' ? '' : e.target.value); }} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                          <option value="all" style={OPTION_STYLE}>All Class Teachers</option>
                          {recipientData.classes.map((c) => <option key={c.class_id} value={c.class_id} style={OPTION_STYLE}>{c.class_name}</option>)}
                        </select>
                        {formData.target_details.class_id && formData.target_details.class_id !== 'all' && (
                          <div>
                            <label className="text-white/70 text-sm block">Section</label>
                            <select value={formData.target_details.section || 'all'} onChange={(e) => updateTargetDetails('section', e.target.value)} className="w-full px-3 py-3 bg-white/10 border border-white/20 rounded-xl text-white">
                              <option value="all" style={OPTION_STYLE}>All Sections</option>
                              {sections.map((section) => <option key={section} value={section} style={OPTION_STYLE}>{section}</option>)}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                    {formData.recipient_role === 'all' && <p className="text-white/60 text-sm">This notification is intended for all roles.</p>}
                  </div>
                )}
                {modalFor === 'event' && (
                  <div>
                    <label className="text-white/70 text-sm block mb-1">Applicable Class</label>
                    <select
                      value={formData.applicable_class}
                      onChange={(e) => setFormData({ ...formData, applicable_class: e.target.value })}
                      className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white focus:outline-none focus:border-white/40"
                    >
                      <option value="all" style={OPTION_STYLE}>All Classes</option>
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((num) => (
                        <option key={num} value={num} style={OPTION_STYLE}>Class {num}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3 mt-6">
                <button
                  onClick={handleAdd}
                  className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:shadow-lg transition"
                >
                  {modalType === 'add' ? `Add ${modalFor === 'notice' ? 'Notice' : 'Event'}` : 'Save Changes'}
                </button>
                <button
                  onClick={() => { setIsModalOpen(false); resetForm(); }}
                  className="flex-1 py-3 bg-white/10 text-white rounded-xl font-semibold hover:bg-white/20 transition"
                >
                  Cancel
                </button>
              </div>
                </>
              )}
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




