'use client';

import { useEffect } from 'react';

export default function LoginPage() {
  useEffect(() => {
    const loginPortalUrl = process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL;

    if (!loginPortalUrl) {
      console.error('Login Portal URL is not configured');
      return;
    }

    window.location.replace(loginPortalUrl);
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <p>Redirecting to SGS Login Portal...</p>
    </div>
  );
}