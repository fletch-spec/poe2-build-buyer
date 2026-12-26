import test from 'node:test';
import assert from 'node:assert/strict';
import limits from '../limits.cjs';

const at = (state, rule = '5:10:60,15:60:300,30:300:1800') => ({ 'X-Rate-Limit-Rules': ['Ip'], 'X-Rate-Limit-Ip': [rule], 'X-Rate-Limit-Ip-State': [state] });
test('searches are held just before the trade site would refuse them', () => {
  const w = limits.waitFor;
  assert.deepEqual(w(200, at('1:10:0,1:60:0,1:300:0')), { wait: 0, refused: false });
  assert.deepEqual(w(200, at('4:10:0,4:60:0,4:300:0')), { wait: 10, refused: false });
  assert.deepEqual(w(200, at('1:10:0,14:60:0,20:300:0')), { wait: 60, refused: false });
  assert.deepEqual(w(200, at('6:10:60,6:60:0,6:300:0')), { wait: 60, refused: true });
  assert.deepEqual(w(429, { ...at('6:10:41,6:60:0,31:300:1700'), 'Retry-After': ['1701'] }), { wait: 1701, refused: true });
  assert.deepEqual(w(429, {}), { wait: 60, refused: true });
  assert.deepEqual(w(200, null), { wait: 0, refused: false });
  assert.deepEqual(w(200, { 'x-rate-limit-rules': 'Ip,Account', 'x-rate-limit-ip': '8:10:60', 'x-rate-limit-ip-state': '1:10:0', 'x-rate-limit-account': '3:5:60', 'x-rate-limit-account-state': '2:5:0' }), { wait: 5, refused: false });
  assert.deepEqual(w(200, at('nonsense', '')), { wait: 0, refused: false });
});
