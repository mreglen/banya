import { fetchBaseQuery } from '@reduxjs/toolkit/query/react';

const API_BASE_URL = process.env.REACT_APP_API_URL || '/api';
const DEV_FALLBACK_API_URL = 'http://127.0.0.1:8000/api';
const isDev = process.env.NODE_ENV === 'development';

const prepareHeaders = (headers) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
};

export const baseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,
  prepareHeaders,
});

const fallbackBaseQuery = fetchBaseQuery({
  baseUrl: DEV_FALLBACK_API_URL,
  prepareHeaders,
});

let refreshPromise = null;

function clearSessionAndRedirect() {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('session_expires_at');
  localStorage.removeItem('remember_me');
  if (!window.location.pathname.startsWith('/admin/login')) {
    window.location.href = '/admin/login';
  }
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = localStorage.getItem('refresh_token');
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      const request = (baseUrl) => fetch(`${baseUrl}/admin/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${refreshToken}` },
      });

      let response = await request(API_BASE_URL);
      if (!response.ok && isDev && API_BASE_URL === '/api') {
        response = await request(DEV_FALLBACK_API_URL);
      }
      if (!response.ok) {
        throw new Error(`Refresh failed with status ${response.status}`);
      }

      const data = await response.json();
      localStorage.setItem('access_token', data.access_token);
      if (data.refresh_token) {
        localStorage.setItem('refresh_token', data.refresh_token);
      }
      if (data.expires_in) {
        localStorage.setItem('session_expires_at', Date.now() + (data.expires_in * 1000));
      }
      return data.access_token;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function executeWithFallback(args, api, extraOptions) {
  const result = await baseQuery(args, api, extraOptions);
  const shouldRetryWithFallback =
    isDev &&
    API_BASE_URL === '/api' &&
    result?.error &&
    (result.error.status === 502 || result.error.status === 'FETCH_ERROR');

  if (shouldRetryWithFallback) {
    return fallbackBaseQuery(args, api, extraOptions);
  }
  return result;
}

const baseQueryWithReauth = async (args, api, extraOptions) => {
  let result = await executeWithFallback(args, api, extraOptions);
  const url = typeof args === 'string' ? args : args.url;
  const isRefreshRequest = url?.includes('/admin/refresh');

  if (result?.error?.status === 401 && !isRefreshRequest) {
    try {
      await refreshAccessToken();
      result = await executeWithFallback(args, api, extraOptions);
    } catch (error) {
      clearSessionAndRedirect();
    }
  }

  return result;
};

export default baseQueryWithReauth;
