const test = require('node:test');
const assert = require('node:assert/strict');
const { makePlan, validQr, participantResult } = require('./seating.cjs');
test('random plan contains unique in-range seats for 250 participants', () => {
  for (let n = 0; n < 20; n++) {
    const plan = makePlan(250, 25, 10, 'RANDOM_DRAW');
    assert.equal(new Set(plan.map(s => s.table + ':' + s.chair)).size, 250);
    assert.ok(plan.every(s => s.table >= 1 && s.table <= 25 && s.chair >= 1 && s.chair <= 10));
  }
});
test('rejects duplicate, missing and out-of-range placements and bad mode/capacity', () => {
  const seat = {table:1,chair:1};
  for (const input of [[2,1,2,'PRE_ASSIGNED',[seat,seat]], [2,1,2,'PRE_ASSIGNED',[seat]], [1,1,2,'PRE_ASSIGNED',[{table:2,chair:1}]], [3,1,2,'RANDOM_DRAW'], [1,1,1,'OTHER']]) {
    assert.throws(() => makePlan(...input), RangeError);
  }
  assert.deepEqual(makePlan(1,1,2,'PRE_ASSIGNED',[seat]),[seat]);
});
test('QR restricted to preassigned mode and expires exactly at deadline', () => {
  const token = 'a'.repeat(32);
  const s = {mode:'PRE_ASSIGNED',qr:{token,expiresAt:100}};
  assert.equal(validQr(s,token,99),true);
  assert.equal(validQr(s,token,100),false);
  assert.equal(validQr(s,'b'.repeat(32),99),false);
  assert.equal(validQr({...s,mode:'RANDOM_DRAW'},token,99),false);
  assert.equal(validQr({...s,qr:null},token,99),false);
});
test('participant seat hidden until reveal or completed check-in', () => {
  const s = {mode:'RANDOM_DRAW',names:['A'],plan:[{table:1,chair:2}]};
  const r = {revealAt:2000,confirmBy:12000,confirmedAt:null};
  assert.equal(participantResult(s,0,r,1999).seat,null);
  assert.deepEqual(participantResult(s,0,r,2000).seat,s.plan[0]);
  assert.equal(participantResult(s,0,r,11999).status,'pending');
  assert.equal(participantResult(s,0,r,12000).status,'confirmed');
  const assigned={...s,mode:'PRE_ASSIGNED'};
  assert.equal(participantResult(assigned,0,null,0),null);
  assert.equal(participantResult(assigned,0,{attendanceAt:500,confirmedAt:500},500).attendanceAt,500);
});
