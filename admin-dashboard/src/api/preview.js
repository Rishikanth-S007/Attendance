import { AxiosError } from 'axios';
import { ALLOWANCES, LEAVE_TYPES, buildPreviewData } from './previewData.js';

// ?preview=1 runs the dashboard on built-in sample data: no server, no sign-in. The pages are unchanged;
// this file replaces axios's network layer with an in-memory stand-in for the API.
// Use ?preview=0 to leave preview mode in the same tab.
//
// A public demo deployment (e.g. Vercel) has no backend, so build it with
// VITE_DEFAULT_PREVIEW=1: the plain URL then opens in preview mode and
// ?preview=0 is the only way out. Without that variable nothing changes.

const FLAG = 'attendance_preview';
const TOKEN = 'preview-sample';
const DEFAULT_ON = typeof import.meta !== 'undefined' && !!import.meta.env && import.meta.env.VITE_DEFAULT_PREVIEW === '1';
let active = false;

function detect() {
  if (typeof window === 'undefined') return false;
  const q = new URLSearchParams(window.location.search).get('preview');
  const turnOn = () => {
    localStorage.setItem('admin_token', TOKEN);
    localStorage.setItem('admin_name', 'Sample admin');
  };
  try {
    if (q === '1') {
      sessionStorage.setItem(FLAG, '1');
      turnOn();
      return true;
    }
    if (q === '0') sessionStorage.setItem(FLAG, '0');
    const flag = sessionStorage.getItem(FLAG);
    if (flag === '1' || (flag === null && DEFAULT_ON)) {
      turnOn();
      return true;
    }
    // Never leave the sample token behind for a real session.
    if (localStorage.getItem('admin_token') === TOKEN) {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_name');
    }
  } catch {
    return q === '1' || (DEFAULT_ON && q !== '0'); // storage blocked: lasts for this page load only
  }
  return false;
}
active = detect();
export const isPreview = () => active;

let db = null;
const data = () => (db = db || buildPreviewData());
export const resetPreview = () => { db = null; };

class PreviewError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const ok = (message, body = {}) => ({ status: 200, body: { success: true, message, ...body } });
const created = (message, body = {}) => ({ status: 201, body: { success: true, message, ...body } });

const newId = (p) => `${p}${data().nextId++}`;
const findEmp = (id) => data().employees.find((e) => e.employeeId === id || e._id === id);
const need = (x, what) => { if (!x) throw new PreviewError(404, `${what} not found`); return x; };
const byDate = (a, b) => (a.date === b.date ? a.employeeId.localeCompare(b.employeeId) : b.date.localeCompare(a.date));

function summary() {
  const d = data();
  const act = d.employees.filter((e) => e.status === 'active');
  const todays = d.records.filter((r) => r.date === d.today);
  const onLeave = d.leaves.filter((l) => l.status === 'approved' && l.startDate <= d.today && l.endDate >= d.today).length;
  const present = todays.length;
  const absent = Math.max(0, act.length - present - onLeave);
  const expected = present + absent;
  return {
    date: d.today,
    totalEmployees: act.length,
    present,
    late: todays.filter((r) => r.outcome === 'late').length,
    halfDay: todays.filter((r) => r.outcome === 'half_day').length,
    onLeave,
    absent,
    checkedOut: todays.filter((r) => r.status === 'checked_out').length,
    holiday: null,
    attendancePercentage: expected ? Number(((present / expected) * 100).toFixed(2)) : 0,
  };
}

function balance(employeeId) {
  const d = data();
  return LEAVE_TYPES.map((type) => {
    const mine = d.leaves.filter((l) => l.employeeId === employeeId && l.type === type);
    const used = mine.filter((l) => l.status === 'approved').reduce((s, l) => s + l.days, 0);
    const pending = mine.filter((l) => l.status === 'pending').reduce((s, l) => s + l.days, 0);
    const allowance = ALLOWANCES[type];
    return { type, allowance, used, pending, remaining: allowance === null ? null : allowance - used - pending };
  });
}

function csv(kind, params) {
  const d = data();
  const from = params.startDate || '0000-00-00';
  const to = params.endDate || '9999-99-99';
  if (kind === 'attendance') {
    const rows = d.records.filter((r) => r.date >= from && r.date <= to && (!params.employeeId || r.employeeId === params.employeeId)).sort(byDate);
    const head = 'Employee ID,Date,Check-in,Check-out,Worked (min),Outcome,Late (min)';
    return [head, ...rows.map((r) => [r.employeeId, r.date, r.checkIn?.timestamp || '', r.checkOut?.timestamp || '', r.workedMinutes, r.outcome, r.lateMinutes].join(','))].join('\n');
  }
  const head = 'Employee ID,Name,Department,Days present,Late days';
  return [head, ...d.employees.map((e) => {
    const mine = d.records.filter((r) => r.employeeId === e.employeeId && r.date >= from && r.date <= to);
    return [e.employeeId, e.name, e.department, mine.length, mine.filter((r) => r.outcome === 'late').length].join(',');
  })].join('\n');
}

function patch(target, body, keys) {
  keys.forEach((k) => { if (body[k] !== undefined) target[k] = body[k]; });
  return target;
}

// [method, pattern, handler(match, {params, body})]
const ROUTES = [
  ['GET', /^\/dashboard\/summary$/, () => ok('Dashboard summary retrieved', summary())],
  ['GET', /^\/dashboard\/today$/, () => ok("Today's attendance retrieved", { records: data().records.filter((r) => r.date === data().today) })],

  ['GET', /^\/employees$/, (m, { params }) => {
    const q = String(params.search || '').toLowerCase();
    const list = data().employees.filter((e) => !q || [e.name, e.employeeId, e.department].some((v) => String(v).toLowerCase().includes(q)));
    return ok('Employees retrieved', { employees: list });
  }],
  ['GET', /^\/employees\/([^/]+)$/, (m) => ok('Employee retrieved', { employee: need(findEmp(m[1]), 'Employee') })],
  ['POST', /^\/employees$/, (m, { body }) => {
    if (findEmp(body.employeeId)) throw new PreviewError(409, 'An employee with this ID already exists');
    const e = { _id: newId('e'), faceRegistered: false, faceSamples: 0, status: 'active', shiftId: null, officeId: null, ...body };
    data().employees.push(e);
    return created('Employee created', { employee: e });
  }],
  ['PUT', /^\/employees\/([^/]+)$/, (m, { body }) => ok('Employee updated', { employee: patch(need(findEmp(m[1]), 'Employee'), body, ['name', 'department', 'designation', 'email', 'phone', 'shiftId', 'officeId', 'status']) })],
  ['DELETE', /^\/employees\/([^/]+)$/, (m) => { const e = need(findEmp(m[1]), 'Employee'); e.status = 'inactive'; return ok('Employee deactivated', { employee: e }); }],
  ['POST', /^\/employees\/([^/]+)\/register-face$/, () => { throw new PreviewError(400, 'Face registration needs the camera and the face service, so it is switched off in the sample-data preview.'); }],

  ['GET', /^\/attendance$/, (m, { params }) => {
    const list = data().records.filter((r) => (!params.date || r.date === params.date) && (!params.employeeId || r.employeeId === params.employeeId)
      && (!params.status || r.status === params.status) && (!params.outcome || r.outcome === params.outcome)).sort(byDate);
    return ok('Attendance retrieved', { records: list });
  }],
  ['GET', /^\/attendance\/employee\/([^/]+)$/, (m) => ok('Employee attendance history retrieved', { records: data().records.filter((r) => r.employeeId === m[1]).sort(byDate) })],
  ['PUT', /^\/attendance\/([^/]+)$/, (m, { body }) => {
    const r = need(data().records.find((x) => x._id === m[1]), 'Record');
    if (body.checkIn) r.checkIn = { ...r.checkIn, ...body.checkIn };
    if (body.checkOut !== undefined) r.checkOut = body.checkOut ? { ...(r.checkOut || { verificationMethod: 'manual' }), ...body.checkOut } : null;
    r.status = r.checkOut ? 'checked_out' : 'present';
    r.workedMinutes = r.checkOut ? Math.max(0, Math.round((Date.parse(r.checkOut.timestamp) - Date.parse(r.checkIn.timestamp)) / 60000)) : 0;
    r.edited = true;
    return ok('Attendance updated', { record: r });
  }],
  ['POST', /^\/attendance$/, (m, { body }) => {
    const emp = need(findEmp(body.employeeId), 'Employee');
    const mk = (ts) => (ts ? { timestamp: ts, verificationMethod: 'manual' } : null);
    const checkOut = mk(body.checkOut);
    const rec = {
      _id: newId('a'), employeeId: emp.employeeId, date: body.date, checkIn: mk(body.checkIn), checkOut, status: checkOut ? 'checked_out' : 'present',
      shiftName: 'General', dayType: 'working', outcome: 'on_time', lateMinutes: 0, earlyLeaveMinutes: 0,
      workedMinutes: checkOut ? Math.max(0, Math.round((Date.parse(checkOut.timestamp) - Date.parse(body.checkIn)) / 60000)) : 0, overtimeMinutes: 0, edited: true,
    };
    data().records.push(rec);
    return created('Attendance recorded', { record: rec });
  }],

  ['GET', /^\/config\/shifts$/, () => ok('Shifts retrieved', { shifts: data().shifts })],
  ['POST', /^\/config\/shifts$/, (m, { body }) => { const s = { _id: newId('s'), status: 'active', isDefault: false, ...body }; data().shifts.push(s); return created('Shift created', { shift: s }); }],
  ['PUT', /^\/config\/shifts\/([^/]+)$/, (m, { body }) => {
    const s = need(data().shifts.find((x) => x._id === m[1]), 'Shift');
    if (body.isDefault) data().shifts.forEach((x) => { x.isDefault = false; });
    return ok('Shift updated', { shift: Object.assign(s, body) });
  }],
  ['DELETE', /^\/config\/shifts\/([^/]+)$/, (m) => { const s = need(data().shifts.find((x) => x._id === m[1]), 'Shift'); if (s.isDefault) throw new PreviewError(400, 'The default shift cannot be deleted'); data().shifts = data().shifts.filter((x) => x !== s); return ok('Shift deleted'); }],

  ['GET', /^\/config\/offices$/, () => ok('Offices retrieved', { offices: data().offices })],
  ['POST', /^\/config\/offices$/, (m, { body }) => { const o = { _id: newId('o'), status: 'active', ...body }; data().offices.push(o); return created('Office created', { office: o }); }],
  ['PUT', /^\/config\/offices\/([^/]+)$/, (m, { body }) => ok('Office updated', { office: Object.assign(need(data().offices.find((x) => x._id === m[1]), 'Office'), body) })],
  ['DELETE', /^\/config\/offices\/([^/]+)$/, (m) => { data().offices = data().offices.filter((x) => x._id !== m[1]); return ok('Office deleted'); }],

  ['GET', /^\/config\/holidays$/, (m, { params }) => ok('Holidays retrieved', { holidays: data().holidays.filter((h) => !params.year || h.date.startsWith(String(params.year))).sort((a, b) => a.date.localeCompare(b.date)) })],
  ['POST', /^\/config\/holidays$/, (m, { body }) => {
    if (data().holidays.some((h) => h.date === body.date)) throw new PreviewError(409, 'A holiday already exists on this date');
    const h = { _id: newId('h'), ...body }; data().holidays.push(h); return created('Holiday added', { holiday: h });
  }],
  ['DELETE', /^\/config\/holidays\/([^/]+)$/, (m) => { data().holidays = data().holidays.filter((h) => h._id !== m[1]); return ok('Holiday removed'); }],

  ['GET', /^\/config\/devices$/, () => ok('Devices retrieved', { devices: data().devices })],
  ['POST', /^\/config\/devices$/, (m, { body }) => {
    const device = { _id: newId('d'), name: body.name, keyPrefix: 'dk_demo', status: 'active' };
    data().devices.unshift(device);
    return created('Device created. Copy the key now: it will not be shown again.', { device, key: 'dk_sample_key_not_valid_anywhere' });
  }],
  ['DELETE', /^\/config\/devices\/([^/]+)$/, (m) => { const d = need(data().devices.find((x) => x._id === m[1]), 'Device'); d.status = 'revoked'; return ok('Device revoked', { device: d }); }],

  ['GET', /^\/leaves$/, (m, { params }) => ok('Leave requests retrieved', { leaves: data().leaves.filter((l) => !params.status || l.status === params.status) })],
  ['GET', /^\/leaves\/balance\/([^/]+)$/, (m) => ok('Leave balance retrieved', { balance: balance(m[1]) })],
  ['POST', /^\/leaves$/, (m, { body }) => {
    need(findEmp(body.employeeId), 'Employee');
    const days = Math.max(1, Math.round((Date.parse(body.endDate) - Date.parse(body.startDate)) / 86400000) + 1);
    const l = { _id: newId('l'), requestedVia: 'admin', status: 'approved', days, reason: '', ...body };
    data().leaves.unshift(l);
    return created('Leave recorded', { leave: l });
  }],
  ['PATCH', /^\/leaves\/([^/]+)\/decision$/, (m, { body }) => { const l = need(data().leaves.find((x) => x._id === m[1]), 'Leave'); l.status = body.status; l.decisionNote = body.note || ''; return ok(`Leave ${body.status}`, { leave: l }); }],
  ['POST', /^\/leaves\/([^/]+)\/cancel$/, (m) => { const l = need(data().leaves.find((x) => x._id === m[1]), 'Leave'); l.status = 'cancelled'; return ok('Leave cancelled', { leave: l }); }],

  ['POST', /^\/auth\/login$/, () => ok('Login successful', { token: 'preview-sample', admin: { id: 'preview', name: 'Sample admin', role: 'super_admin' } })],
];

function parseBody(raw) {
  if (raw == null || raw === '') return {};
  if (typeof raw === 'string') { try { return JSON.parse(raw); } catch { return {}; } }
  return typeof raw === 'object' && !(typeof FormData !== 'undefined' && raw instanceof FormData) ? raw : {};
}

export function handle(method, url, params = {}, body = {}) {
  const path = String(url).replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '').split('?')[0];
  const rep = /^\/reports\/(attendance|summary)$/.exec(path);
  if (method === 'GET' && rep) {
    return { status: 200, body: new Blob([csv(rep[1], params)], { type: 'text/csv' }), headers: { 'content-disposition': `attachment; filename="${rep[1]}-sample.csv"` } };
  }
  for (const [m, re, fn] of ROUTES) {
    if (m !== method) continue;
    const match = re.exec(path);
    if (match) {
      try { return fn(match, { params, body }); } catch (e) {
        if (e instanceof PreviewError) return { status: e.status, body: { success: false, message: e.message } };
        throw e;
      }
    }
  }
  return { status: 404, body: { success: false, message: 'Route not found' } };
}

// Plugs into axios as `adapter`.
export async function previewAdapter(config) {
  const method = String(config.method || 'get').toUpperCase();
  const r = handle(method, config.url, config.params || {}, parseBody(config.data));
  const response = { data: r.body, status: r.status, statusText: String(r.status), headers: r.headers || {}, config, request: {} };
  if (r.status >= 200 && r.status < 300) return response;
  throw new AxiosError(r.body.message || 'Request failed', r.status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST', config, {}, response);
}
