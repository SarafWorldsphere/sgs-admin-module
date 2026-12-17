'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ConfirmModal from '../../components/ConfirmModal';
import { 
  Users, 
  BookOpen,
  Settings,
  Menu,
  X,
  LogOut,
  Calendar,
  ClipboardList,
  UserCog
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

/**
 * The school crest, or its initials when there is no logo on file.
 *
 * An empty src would show a broken image, so a school without a logo would look
 * the whole dashboard down rather than simply looking plainer. Initials are
 * also a better empty state than a blank circle: the sidebar still says
 * which school you are looking at.
 */
function SchoolMark({ name, logo, className }: { name: string; logo: string | null; className: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

  if (!logo) {
    return (
      <div className={`${className} flex items-center justify-center bg-white/10 text-white font-bold`}>
        {initials || '?'}
      </div>
    );
  }

  return (
    <div className={`${className} relative overflow-hidden`}>
      {/*
        A plain <img>, not next/image.

        next/image writes its optimizer URL as
        /admin/_next/image?url=%2Fassets%2F... — the endpoint carries the
        basePath but the url parameter does not. The optimizer then fetches
        /assets/... from the app, which only serves the file at
        /admin/assets/..., so it answered 400 "The requested resource isn't a
        valid image" and the circle stayed empty.

        It also keeps working when NEXT_PUBLIC_ASSETS_ORIGIN points at S3:
        next/image refuses a remote host unless it is listed in
        images.remotePatterns, which would be a second thing to remember at
        the moment we switch. Faculty renders the same logo with a plain img
        for the same reason.
      */}
      <img src={logo} alt={`${name} logo`} className="absolute inset-0 h-full w-full object-cover" />
    </div>
  );
}

export default function AdminLayoutClient({
  children,
  tenant,
  adminName,
}: {
  children: React.ReactNode;
  tenant: { name: string; logo: string | null };
  adminName?: string;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [displayName, setDisplayName] = useState(adminName || 'Admin');

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [pathname]);
  useEffect(() => {
  const token = sessionStorage.getItem('admin_token');
  if (!token) return;

  try {
    const base64 = token.split('.')[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const padded = base64.padEnd(
      Math.ceil(base64.length / 4) * 4,
      '='
    );

    const payload = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(padded), c => c.charCodeAt(0))
      )
    );

    if (typeof payload.name === 'string' && payload.name.trim()) {
      setDisplayName(payload.name.trim());
    }
  } catch (error) {
    console.error('Unable to read admin name:', error);
  }
}, []);

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

const confirmLogout = async () => {
  try {
    await fetch('/admin/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
  } finally {
    localStorage.clear();
    sessionStorage.clear();
    window.location.href = window.location.origin;
  }
};

  // CRUCIAL FIX: Paths here DO NOT have '/admin' in them.
  // Next.js <Link> will automatically add the basePath '/admin'
  // resulting in the correct URL /admin/students
  const menuItems = [
    { id: 'students', name: 'Students', icon: Users, path: '/admin/students', color: 'from-blue-500 to-cyan-500' },
    { id: 'teachers', name: 'Teachers', icon: BookOpen, path: '/admin/teachers', color: 'from-green-500 to-emerald-500' },
    {
  id: 'user-access',
  name: 'Admin / HM',
  icon: UserCog,
  path: '/admin/user-access',
  color: 'from-cyan-500 to-blue-500'
},
    { id: 'timetable', name: 'Timetable', icon: Calendar, path: '/admin/timetable', color: 'from-orange-500 to-red-500' },
    { id: 'academic-setup', name: 'Academic Setup', icon: Calendar, path: '/admin/academic-setup', color: 'from-orange-500 to-amber-500' },
    { id: 'class-configuration', name: 'Class Configuration', icon: Calendar, path: '/admin/class-configuration', color: 'from-teal-500 to-cyan-500' },
    { id: 'syllabus-plan', name: 'Syllabus Plan', icon: ClipboardList, path: '/admin/syllabus-plan', color: 'from-indigo-500 to-blue-500' },
    { id: 'others', name: 'Others', icon: Settings, path: '/admin/others', color: 'from-purple-500 to-pink-500' },
  ];

  const SidebarContent = ({ isMobile = false }) => {
    const isExpanded = isMobile ? true : sidebarOpen;
    return (
      <>
        <div className="p-6">
          <div className="flex items-center justify-between mb-8">
            {isExpanded && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center w-full"
              >
                <SchoolMark
                  name={tenant.name}
                  logo={tenant.logo}
                  className="w-20 h-20 rounded-full border-2 border-yellow-400/40 shadow-lg shadow-yellow-500/20 bg-white/5 text-xl"
                />
                <div className="text-center mt-2">
                  <h1 className="text-white font-bold text-xl">{tenant.name}</h1>
                  <p className="text-white/40 text-[10px] uppercase tracking-wider">Admin Portal</p>
                </div>
              </motion.div>
            )}
            {!isExpanded && (
              <button 
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="text-white/70 hover:text-white transition-colors"
              >
                <Menu size={24} />
              </button>
            )}
          </div>

          <nav className="space-y-2 mt-4">
            {menuItems.map((item) => {
              // Check if current path ends with the item path to handle basePath
              const isActive = pathname.endsWith(item.path);
              return (
                <Link href={item.path} key={item.id}>
                  <motion.div
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all cursor-pointer ${
                      isActive 
                        ? `bg-gradient-to-r ${item.color} text-white shadow-lg` 
                        : 'text-white/60 hover:text-white hover:bg-white/10'
                    }`}
                    whileHover={{ x: 5 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <item.icon size={20} />
                    {isExpanded && <span className="font-medium">{item.name}</span>}
                  </motion.div>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="absolute bottom-12 left-0 right-0 px-6">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-white/60 hover:text-white hover:bg-white/10 transition-all"
          >
            <LogOut size={20} />
            {isExpanded && <span className="font-medium">Logout</span>}
          </button>
        </div>
      </>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900">
      <motion.aside 
        initial={false}
        animate={{ width: sidebarOpen ? '280px' : '80px' }}
        className="hidden lg:block fixed left-0 top-0 h-full bg-white/5 backdrop-blur-xl border-r border-white/10 z-50"
      >
        <SidebarContent isMobile={false} />
      </motion.aside>

      <AnimatePresence>
        {mobileSidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="lg:hidden fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]"
              onClick={() => setMobileSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.25 }}
              className="lg:hidden fixed left-0 top-0 h-full w-[280px] bg-slate-900/95 backdrop-blur-xl border-r border-white/10 z-[70] overflow-y-auto"
            >
              <button
                onClick={() => setMobileSidebarOpen(false)}
                className="absolute top-4 right-4 text-white/60 hover:text-white p-2 rounded-lg hover:bg-white/10 transition z-10"
                aria-label="Close menu"
              >
                <X size={22} />
              </button>
              <SidebarContent isMobile={true} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main
        className={`transition-all duration-300 ${
          sidebarOpen ? 'lg:ml-[280px]' : 'lg:ml-[80px]'
        } ml-0`}
      >
        <div className="bg-white/5 backdrop-blur-xl border-b border-white/10 sticky top-0 z-40">
          <div className="px-4 sm:px-6 lg:px-8 py-3 lg:py-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={() => setMobileSidebarOpen(true)}
                  className="lg:hidden flex-shrink-0 p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition"
                  aria-label="Open menu"
                >
                  <Menu size={22} />
                </button>

                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl lg:text-2xl font-bold text-white flex items-center gap-2 truncate">
                    <span>👋</span>
                   <span className="truncate">
Welcome, {displayName}!
</span>
                  </h2>
                <p className="text-white/60 text-xs sm:text-sm mt-1 hidden sm:block">
  Records, Timetables &amp; Notifications — streamlined effortlessly across your school.
</p>

<p className="text-cyan-300/80 text-xs mt-1">
  ✨ Powered by SWAIS AI
</p>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-shrink-0">
                <SchoolMark
                  name={tenant.name}
                  logo={tenant.logo}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl border border-yellow-400/20 text-xs"
                />
                <div className="text-right hidden sm:block">
                  <p className="text-white text-sm font-bold">SWAIS</p>
                  <p className="text-white/60 text-xs">SARASWATI</p>
                </div>
              </div> 
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 lg:p-8">
          {children}
        </div>
      </main>

      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Logout?"
        message="Are you sure you want to logout from this page?"
        confirmText="Yes, Logout"
        cancelText="Cancel"
        variant="warning"
        onConfirm={confirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </div>
  );
}