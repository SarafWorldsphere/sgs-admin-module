const LOGIN_PORTAL_URL =
  process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL || 'http://localhost:3000';

export const fetchWithAuth = async (url, options = {}) => {
  const token = typeof window !== 'undefined' ? sessionStorage.getItem('admin_token') : null;
  const requestUrl = typeof window !== 'undefined'
    ? new URL(url, window.location.origin)
    : null;
  const isSameOrigin =
    typeof window !== 'undefined' && requestUrl?.origin === window.location.origin;
  const headers = new Headers(options.headers);

  if (token && isSameOrigin && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  try {
    const response = await fetch(url, { ...options, headers });

    if (response.status === 401 && typeof window !== 'undefined') {
      sessionStorage.removeItem('admin_token');
      window.location.replace(LOGIN_PORTAL_URL);
      throw new Error('Unauthorized');
    }

    return response;
  } catch (error) {
    console.error('Fetch error:', error);
    throw error;
  }
};
