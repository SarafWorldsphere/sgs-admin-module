const LOGIN_PORTAL_URL =
  process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL || 'http://127.0.0.1:3000';

export const fetchWithAuth = async (url, options = {}) => {
  const token = typeof window !== 'undefined' ? sessionStorage.getItem('admin_token') : null;

  const headers = { ...options.headers };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, { ...options, headers });

    if (response.status === 401 && typeof window !== 'undefined') {
      sessionStorage.removeItem('admin_token');
      window.location.replace(LOGIN_PORTAL_URL);
      throw new Error('Unauthorized');
    }
    
    // For 500 errors (like DB crashes), pass the response back so the UI can show "Load Failed"
    return response;
  } catch (error) {
    console.error('Fetch error:', error);
    throw error;
  }
};