
import { fetchWithAuth } from './fetchWithAuth';

export const fetchApi = (url, options = {}) => {
  return fetchWithAuth(url, options);
};
