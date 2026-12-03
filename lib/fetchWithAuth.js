// lib/fetchWithAuth.js

export async function fetchWithAuth(url, options = {}) {
  // Get the token from sessionStorage (set during login)
  const token = typeof window !== 'undefined' ? sessionStorage.getItem('admin_token') : null;

  const headers = {
    ...options.headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const error = new Error(
      errorData.error || errorData.detail || `Request failed with status ${response.status}`
    );
    error.status = response.status;
    error.data = errorData;
    throw error;
  }

  return response;
}