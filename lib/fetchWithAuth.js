
export const fetchWithAuth = async (url, options = {}) => {
  const headers = { ...options.headers };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'same-origin',
    });

    // Session expired or unauthorized
    if (response.status === 401) {
      console.warn('Session expired. Redirecting to Login Portal.');

      if (typeof window !== 'undefined') {
        window.location.replace(
          process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL ||
          'https://staging.sgs.swais.in'
        );
      }

      throw new Error('Unauthorized');
    }

    // Preserve other responses, including 500 errors
    return response;

  } catch (error) {
    console.error('Fetch error:', error);
    throw error;
  }
};
