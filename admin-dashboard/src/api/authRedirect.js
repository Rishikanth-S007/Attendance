// A 401 normally means "your session ended", so the dashboard sends you to the
// sign-in page. A 401 from the sign-in request itself just means "wrong
// password": the form must stay mounted so it can show that message.
export function shouldRedirectToLogin(err, currentPath = '/') {
  if (!err || !err.response || err.response.status !== 401) return false;
  const url = (err.config && err.config.url) || '';
  if (url.includes('/auth/login')) return false;
  return currentPath !== '/login';
}
