// Sample data for the ?preview=1 mode. Everything here is invented: the people, the office and the
// device are not real. The shapes match what the backend returns so the pages need no changes.

const pad = (n) => String(n).padStart(2, '0');
export const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const at = (key, hh, mm) => new Date(`${key}T${pad(hh)}:${pad(mm)}:00`).getTime();

// Small deterministic hash so the sample data looks irregular but never changes between loads.
export function hash(...parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 1000;
}

const EMPLOYEES = [
  ['EMP-1001', 'Meera Raghavan', 'Engineering', 'Backend developer'],
  ['EMP-1002', 'Arjun Natarajan', 'Engineering', 'Frontend developer'],
  ['EMP-1003', 'Divya Subramanian', 'Engineering', 'QA engineer'],
  ['EMP-1004', 'Karthik Venkatesh', 'Operations', 'Operations lead'],
  ['EMP-1005', 'Lakshmi Priya', 'Operations', 'Coordinator'],
  ['EMP-1006', 'Naveen Kumar', 'Sales', 'Account executive'],
  ['EMP-1007', 'Sneha Iyer', 'Sales', 'Sales associate'],
  ['EMP-1008', 'Rahul Menon', 'Finance', 'Accountant'],
  ['EMP-1009', 'Anjali Das', 'HR', 'HR manager'],
  ['EMP-1010', 'Vikram Shetty', 'Engineering', 'DevOps engineer'],
  ['EMP-1011', 'Pooja Nair', 'Operations', 'Support analyst'],
  ['EMP-1012', 'Suresh Babu', 'Finance', 'Payroll clerk'],
];

// The preview treats the most recent working day as "today", so the dashboard is never empty on a weekend.
export function previewToday(now, holidayKeys) {
  let d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  while (d.getDay() === 0 || d.getDay() === 6 || holidayKeys.has(dateKey(d))) d = addDays(d, -1);
  return d;
}

export function buildPreviewData(now = new Date()) {
  const year = now.getFullYear();
  const holidays = [
    [`${year}-01-01`, "New Year's Day"],
    [`${year}-01-26`, 'Republic Day'],
    [`${year}-05-01`, 'May Day'],
    [`${year}-08-15`, 'Independence Day'],
    [`${year}-10-02`, 'Gandhi Jayanti'],
    [`${year}-12-25`, 'Christmas Day'],
  ].map(([date, name], i) => ({ _id: `h${i + 1}`, date, name }));
  const holidayKeys = new Set(holidays.map((h) => h.date));

  const shifts = [
    { _id: 's1', name: 'General', startTime: '09:00', endTime: '18:00', graceMinutes: 10, halfDayLateMinutes: 120, halfDayWorkedMinutes: 240, overtimeAfterMinutes: 30, workingDays: [1, 2, 3, 4, 5], isDefault: true, status: 'active' },
    { _id: 's2', name: 'Early', startTime: '07:00', endTime: '16:00', graceMinutes: 10, halfDayLateMinutes: 120, halfDayWorkedMinutes: 240, overtimeAfterMinutes: 30, workingDays: [1, 2, 3, 4, 5, 6], isDefault: false, status: 'active' },
  ];
  const offices = [
    { _id: 'o1', name: 'Head office', latitude: 11.0168, longitude: 76.9558, radiusMeters: 150, status: 'active' },
    { _id: 'o2', name: 'Warehouse', latitude: 11.0504, longitude: 76.9712, radiusMeters: 250, status: 'active' },
  ];
  const devices = [
    { _id: 'd1', name: 'Reception tablet', keyPrefix: 'dk_4f1a', status: 'active', lastSeenAt: new Date(now.getTime() - 25 * 60000).toISOString() },
    { _id: 'd2', name: 'Warehouse phone', keyPrefix: 'dk_9c0e', status: 'active', lastSeenAt: new Date(now.getTime() - 3 * 3600000).toISOString() },
    { _id: 'd3', name: 'Old test phone', keyPrefix: 'dk_71b2', status: 'revoked', lastSeenAt: new Date(now.getTime() - 40 * 86400000).toISOString() },
  ];

  const employees = EMPLOYEES.map(([employeeId, name, department, designation], i) => ({
    _id: `e${i + 1}`,
    employeeId,
    name,
    department,
    designation,
    email: `${name.split(' ')[0].toLowerCase()}@example.com`,
    phone: `98${String(40000000 + i * 137913).slice(0, 8)}`,
    shiftId: i === 3 || i === 10 ? 's2' : null,
    officeId: i === 3 || i === 10 ? 'o2' : 'o1',
    faceRegistered: i !== 11,
    faceSamples: i === 11 ? 0 : 3,
    status: i === 7 ? 'inactive' : 'active',
    joiningDate: `${year - 1 - (i % 3)}-0${(i % 9) + 1}-15`,
  }));

  const today = previewToday(now, holidayKeys);
  const todayKey = dateKey(today);
  const records = [];
  let id = 1;
  const active = employees.filter((e) => e.status === 'active');
  for (let back = 0; back < 21; back += 1) {
    const d = addDays(today, -back);
    const key = dateKey(d);
    if (d.getDay() === 0 || d.getDay() === 6 || holidayKeys.has(key)) continue;
    active.forEach((e, idx) => {
      const r = hash(e.employeeId, key);
      // Today is scripted so the dashboard shows a realistic mix; earlier days use the hash.
      const TODAY_ABSENT = ['EMP-1005', 'EMP-1011']; // one absent, one on approved leave (see leaves below)
      const TODAY_LATE = { 'EMP-1003': 27, 'EMP-1006': 41, 'EMP-1009': 150 };
      if (back === 0 ? TODAY_ABSENT.includes(e.employeeId) : r % 17 === 0) return;
      const early = e.shiftId === 's2';
      const startH = early ? 7 : 9;
      const lateMinutes = back === 0 ? TODAY_LATE[e.employeeId] || 0 : r % 6 === 0 ? 14 + (r % 40) : 0;
      let half = back === 0 ? lateMinutes === 150 : r % 29 === 0 && lateMinutes === 0;
      let lateShown = half && back !== 0 ? 150 : lateMinutes;
      let inAt = at(key, startH, 0) + (lateShown ? lateShown + (r % 4) : -(r % 9)) * 60000;
      let checkOut = null;
      let worked = 0;
      if (back === 0) {
        // Keep today's times in the past whatever time of day the preview is opened.
        const limit = now.getTime() - (idx + 2) * 4 * 60000;
        if (inAt > limit) { inAt = limit; lateShown = 0; half = false; } // not late if they have not arrived yet
        if (r % 5 === 0) {
          checkOut = Math.min(at(key, startH + 9, r % 20), now.getTime() - 60000);
          if (checkOut <= inAt) checkOut = null;
        }
      } else {
        checkOut = at(key, startH + 9, (r % 25)) + (r % 4 === 0 ? 40 * 60000 : 0);
      }
      if (checkOut) worked = Math.max(0, Math.round((checkOut - inAt) / 60000));
      const outcome = half ? 'half_day' : lateShown ? 'late' : 'on_time';
      const loc = { distanceMeters: 10 + (r % 90), accuracy: 12 + (r % 20) };
      records.push({
        _id: `a${id++}`,
        employeeId: e.employeeId,
        date: key,
        checkIn: { timestamp: new Date(inAt).toISOString(), verificationScore: Number((0.86 + (r % 12) / 100).toFixed(2)), verificationMethod: 'face_embedding', location: loc },
        checkOut: checkOut ? { timestamp: new Date(checkOut).toISOString(), verificationScore: 0.9, verificationMethod: 'face_embedding', location: loc } : null,
        status: checkOut ? 'checked_out' : 'present',
        shiftName: early ? 'Early' : 'General',
        dayType: 'working',
        outcome,
        lateMinutes: lateShown,
        earlyLeaveMinutes: 0,
        workedMinutes: worked,
        overtimeMinutes: worked > 9 * 60 + 30 ? worked - 9 * 60 : 0,
        edited: false,
      });
    });
  }

  const d = (n) => dateKey(addDays(today, n));
  const leaves = [
    { _id: 'l1', employeeId: 'EMP-1003', type: 'sick', startDate: d(1), endDate: d(2), days: 2, reason: 'Fever, doctor advised rest', status: 'pending', requestedVia: 'face_app' },
    { _id: 'l2', employeeId: 'EMP-1006', type: 'casual', startDate: d(6), endDate: d(8), days: 3, reason: 'Family function', status: 'pending', requestedVia: 'face_app' },
    { _id: 'l3', employeeId: 'EMP-1001', type: 'earned', startDate: d(-12), endDate: d(-10), days: 3, reason: 'Travel', status: 'approved', requestedVia: 'admin', decisionNote: 'Approved' },
    { _id: 'l4', employeeId: 'EMP-1009', type: 'casual', startDate: d(-20), endDate: d(-20), days: 1, reason: 'Personal work', status: 'rejected', requestedVia: 'face_app', decisionNote: 'Month-end closing' },
    { _id: 'l6', employeeId: 'EMP-1011', type: 'casual', startDate: d(0), endDate: d(0), days: 1, reason: 'Bank work', status: 'approved', requestedVia: 'face_app' },
    { _id: 'l5', employeeId: 'EMP-1010', type: 'sick', startDate: d(-3), endDate: d(-3), days: 1, reason: 'Migraine', status: 'approved', requestedVia: 'face_app' },
  ];

  return { employees, shifts, offices, devices, holidays, records, leaves, today: todayKey, nextId: 1000 };
}

export const LEAVE_TYPES = ['casual', 'sick', 'earned', 'unpaid'];
export const ALLOWANCES = { casual: 12, sick: 10, earned: 15, unpaid: null };
