// Run with: npm test (node's built-in test runner, no extra dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPreviewData, dateKey, hash, previewToday } from './previewData.js';

// preview.js touches axios and window at import time, so the router is loaded lazily after stubbing window.
globalThis.window = undefined;
const { handle, resetPreview } = await import('./preview.js');

const NOW = new Date('2026-12-26T14:30:00'); // a Saturday

test('hash is deterministic', () => {
  assert.equal(hash('a', 'b'), hash('a', 'b'));
  assert.notEqual(hash('a', 'b'), hash('a', 'c'));
});

test('"today" is the most recent working day', () => {
  const t = previewToday(NOW, new Set(['2026-12-25']));
  assert.equal(dateKey(t), '2026-12-24'); // Saturday, then Friday is a holiday, so Thursday
});

test('sample data is internally consistent', () => {
  const d = buildPreviewData(NOW);
  const ids = new Set(d.employees.map((e) => e.employeeId));
  assert.equal(d.employees.length, 12);
  assert.ok(d.records.every((r) => ids.has(r.employeeId)));
  assert.ok(d.records.every((r) => !r.checkOut || Date.parse(r.checkOut.timestamp) > Date.parse(r.checkIn.timestamp)));
  assert.ok(d.records.every((r) => r.checkIn && Date.parse(r.checkIn.timestamp) <= NOW.getTime()), 'no check-ins in the future');
  assert.equal(new Set(d.records.map((r) => `${r.employeeId}|${r.date}`)).size, d.records.length, 'one record per employee per day');
  assert.ok(d.records.every((r) => !['Sat', 'Sun'].includes(new Date(`${r.date}T12:00:00`).toDateString().slice(0, 3))));
  assert.ok(d.leaves.every((l) => ids.has(l.employeeId)));
});

test('the dashboard summary adds up', () => {
  resetPreview();
  const s = handle('GET', '/dashboard/summary').body;
  assert.equal(s.totalEmployees, 11);
  assert.ok(s.present + s.absent + s.onLeave <= s.totalEmployees + 0);
  assert.ok(s.late <= s.present && s.checkedOut <= s.present);
});

test('employee search and the unknown-route 404', () => {
  resetPreview();
  const r = handle('GET', '/employees', { search: 'meera' }).body.employees;
  assert.equal(r.length, 1);
  assert.equal(handle('GET', '/nope').status, 404);
});

test('creating an employee persists in memory and rejects duplicates', () => {
  resetPreview();
  assert.equal(handle('POST', '/employees', {}, { employeeId: 'EMP-2000', name: 'Test Person' }).status, 201);
  assert.equal(handle('GET', '/employees/EMP-2000').body.employee.name, 'Test Person');
  assert.equal(handle('POST', '/employees', {}, { employeeId: 'EMP-2000', name: 'Again' }).status, 409);
});

test('a leave decision updates the balance', () => {
  resetPreview();
  const before = handle('GET', '/leaves/balance/EMP-1003').body.balance.find((b) => b.type === 'sick');
  assert.equal(before.pending, 2);
  handle('PATCH', '/leaves/l1/decision', {}, { status: 'approved' });
  const after = handle('GET', '/leaves/balance/EMP-1003').body.balance.find((b) => b.type === 'sick');
  assert.equal(after.pending, 0);
  assert.equal(after.used, before.used + 2);
});

test('the default shift cannot be deleted; face registration is refused', () => {
  resetPreview();
  assert.equal(handle('DELETE', '/config/shifts/s1').status, 400);
  assert.equal(handle('POST', '/employees/EMP-1001/register-face').status, 400);
});

test('reports come back as csv with a filename', () => {
  resetPreview();
  const r = handle('GET', '/reports/attendance', { format: 'xlsx' });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-disposition'], /attendance-sample\.csv/);
});
