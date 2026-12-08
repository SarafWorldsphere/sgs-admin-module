
'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  BookOpen,
  Settings,
  Menu,
  X,
  Calendar,
  UserPlus,
  LogOut
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

const LOGIN_PORTAL_URL =
  process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL || 'http://localhost:3000';

export default function AdminLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const pathname = usePathname();
 const [adminUser, setAdminUser] = useState<any>(null);

const userName =
  adminUser?.full_name ||
  adminUser?.login_id ||
  'Admin';

const formattedUserName = userName
  .replace(/([a-z])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/\b\w/g, (char) => char.toUpperCase());
  
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth,
     setIsCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    let active = true;

    const checkAuth = async () => {
      const url = new URL(window.location.href);
      const urlToken = url.searchParams.get('token');

      if (urlToken) {
        sessionStorage.setItem('admin_token', urlToken);
        url.searchParams.delete('token');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }

      try {
        const token = sessionStorage.getItem('admin_token');
        if (!token) {
          window.location.replace(LOGIN_PORTAL_URL);
          return;
        }

        const response = await fetch('/admin/api/auth/verify-token', {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!response.ok) {
          sessionStorage.removeItem('admin_token');
          window.location.replace(LOGIN_PORTAL_URL);
          return;
        }
const data = await response.json();

if (active) {
  setAdminUser(data.user);
  setIsAuthenticated(true);
}
      } catch (error) {
        console.error('Unable to verify admin session:', error);
        setAuthError('Unable to verify your sign-in. Please refresh or try again.');
      } finally {
        if (active) setIsCheckingAuth(false);
      }
    };

    void checkAuth();
    return () => {
      active = false;
    };
  }, []);

  // Close mobile sidebar on route change
  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [pathname]);

  const menuItems = [
    {
      id: 'students',
      name: 'Students',
      icon: Users,
      path: '/admin/students',
      color: 'from-blue-500 to-cyan-500'
    },
    {
      id: 'teachers',
      name: 'Teachers',
      icon: BookOpen,
      path: '/admin/teachers',
      color: 'from-green-500 to-emerald-500'
    },
 
    {
      id: 'timetable',
      name: 'Timetable',
      icon: Calendar,
      path: '/admin/timetable',
      color: 'from-orange-500 to-red-500'
    },
    {
  id: 'user-access',
  name: 'Admin / HM',
  icon: UserPlus,
  path: '/admin/user-access',
  color: 'from-cyan-500 to-blue-500'
},
    {
      id: 'others',
      name: 'Others',
      icon: Settings,
      path: '/admin/others',
      color: 'from-purple-500 to-pink-500'
    },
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
                <div className="w-20 h-20 relative rounded-full overflow-hidden border-2 border-yellow-400/40 shadow-lg shadow-yellow-500/20 bg-white/5">
                  <Image
                    src="/sgslogo.jpeg"
                    alt="SGS School Logo"
                    fill
                    className="object-cover"
                    priority
                  />
                </div>

                <div className="text-center mt-2">
                  <h1 className="text-white font-bold text-xl">
                    SGS High School
                  </h1>
                  <p className="text-white/40 text-[10px] uppercase tracking-wider">
                    Admin Portal
                  </p>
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
              const isActive = pathname === item.path;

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
                    {isExpanded && (
                      <span className="font-medium">{item.name}</span>
                    )}
                  </motion.div>
                </Link>
              );
            })}
          </nav>
          <div className="mt-6 border-t border-white/10 pt-4">
  <button
    type="button"
    onClick={() => setShowLogoutConfirm(true)}
    title="Sign out"
    className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-red-400 hover:text-white hover:bg-red-500/20 transition-all"
  >
    <LogOut size={20} />
    {isExpanded && (
      <span className="font-medium">Sign out</span>
    )}
  </button>
</div>
        </div>

      </>
    );
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex items-center justify-center">
        <p className="text-white font-medium">Verifying secure session...</p>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex items-center justify-center p-4">
        <div className="text-center text-white">
          <p>{authError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-blue-600 px-4 py-2 font-semibold"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900">

      {/* Desktop Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: sidebarOpen ? '280px' : '80px' }}
        className="hidden lg:block fixed left-0 top-0 h-full bg-white/5 backdrop-blur-xl border-r border-white/10 z-50"
      >
        <SidebarContent isMobile={false} />
      </motion.aside>

      {/* Mobile Sidebar */}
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
              >
                <X size={22} />
              </button>

              <SidebarContent isMobile={true} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content */}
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
                >
                  <Menu size={22} />
                </button>

                <div className="min-w-0">
          <h2 className="text-lg sm:text-xl lg:text-2xl font-bold text-white truncate">
  Welcome, {formattedUserName}!
</h2>

<p className="text-white/50 text-xs sm:text-sm mt-1 hidden sm:block">
     Records, Timetables & Notifications — streamlined effortlessly across your school.
  
</p>

<p className="text-yellow-400/80 text-xs mt-1 hidden sm:block">
  ✨ Powered by SWAIS AI
</p>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-shrink-0">
               
                <div className="w-10 h-10 sm:w-12 sm:h-12 relative rounded-xl overflow-hidden border border-yellow-400/20">
                  <Image
                    src="/sgslogo.jpeg"
                    alt="SGS School Logo"
                    fill
                    className="object-cover"
                  />
                </div>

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
            <AnimatePresence>
        {showLogoutConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl"
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="rounded-full bg-red-500/20 p-3">
                  <LogOut className="text-red-400" size={24} />
                </div>

                <h2 className="text-xl font-bold text-white">
                  Confirm Sign Out
                </h2>
              </div>

              <p className="text-white/60 mb-7">
                Are you sure you want to sign out of your Admin account?
              </p>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowLogoutConfirm(false)}
                  className="rounded-lg border border-white/20 px-5 py-2.5 text-white hover:bg-white/10 transition"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.removeItem('admin_token');
                    window.location.replace(
                      `${LOGIN_PORTAL_URL.replace(/\/$/, '')}/logout`
                    );
                  }}
                  className="rounded-lg bg-red-600 px-5 py-2.5 font-semibold text-white hover:bg-red-700 transition"
                >
                  Yes, Sign Out
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
