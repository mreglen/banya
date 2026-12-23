const AUTH_STORAGE_KEYS = [
  'access_token',
  'refresh_token',
  'session_expires_at',
  'remember_me',
  'user',
  'logged_in_username',
];

export const clearAuthStorage = () => {
  AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
};
