'use client';

import Image from 'next/image';

export default function LoginPage() {
  const loginPortalUrl =
    process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL || 'http://127.0.0.1:3000';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-900 to-slate-900 flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          {/* SGS Logo on Login Page - Larger */}
          <div className="w-28 h-28 relative rounded-2xl overflow-hidden mx-auto mb-4 border-4 border-yellow-400/30 shadow-xl shadow-yellow-500/20">
            <Image
              src="/sgslogo.jpeg"
              alt="SGS School Logo"
              width={112}
              height={112}
              className="object-cover"
              priority
            />
          </div>
          <h1 className="text-3xl font-bold text-white">SGS School Admin</h1>
          <p className="text-white/60 mt-2">Sign in to access the dashboard</p>
        </div>

        <div className="bg-white/5 backdrop-blur-xl rounded-2xl p-8 border border-white/10">
          <div className="space-y-4 text-center">
            <p className="text-white/70 text-sm">
              Sign in through the SGS login portal to access the admin dashboard.
            </p>
            <a
              href={loginPortalUrl}
              className="block w-full py-3 bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-xl font-semibold hover:shadow-lg transition-all"
            >
              Continue to SGS sign in
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
