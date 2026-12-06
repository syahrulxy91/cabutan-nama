const test=require('node:test');
const assert=require('node:assert/strict');
const { buildRoster, attendingRoster }=require('./roster.cjs');
const { rankResults, readyForResults }=require('./awards.cjs');

test('master roster keeps non-attendees eligible for awards but not gift or seating',()=>{
  const roster=buildRoster(['A','B','C'],['a@gmail.com','b@gmail.com','c@gmail.com'],[true,false,true]);
  assert.equal(roster.members.length,3);
  assert.deepEqual(attendingRoster(roster),{names:['A','C'],emails:['a@gmail.com','c@gmail.com']});
});
test('member identity remains stable across reorder and Gmail aliases',()=>{
  const old=buildRoster(['A','B'],['ab@gmail.com','b@gmail.com'],[true,false]);
  const next=buildRoster(['B','A'],['b@gmail.com','a.b+tag@gmail.com'],[true,false],old);
  assert.equal(next.members[1].id,old.members[0].id);
  assert.equal(next.members[0].id,old.members[1].id);
  assert.notEqual(next.revision,old.revision);
});
test('missing or invalid participation flags are rejected',()=>{
  assert.throws(()=>buildRoster(['A'],['a@gmail.com'],[]),RangeError);
  assert.throws(()=>buildRoster(['A'],['a@gmail.com'],['false']),RangeError);
});
test('results are released only at exact nonzero 100% completion',()=>{
  for(const [eligible,voted] of [[0,0],[100,99],[100,101],[1,0]])assert.equal(readyForResults(eligible,voted),false);
  assert.equal(readyForResults(100,100),true);
});
test('ranking is descending with explicit ties and zero votes included',()=>{
  const nominees=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'},{id:'d',name:'D'}];
  const rows=rankResults(nominees,new Map([['a',2],['b',4],['c',4]]),10);
  assert.deepEqual(rows.map(r=>[r.id,r.rank,r.votes]),[['b',1,4],['c',1,4],['a',3,2],['d',4,0]]);
  assert.throws(()=>rankResults(nominees,new Map([['a',5]]),10),/integrity/);
});

test('attending identity comparison ignores order and aliases but detects membership changes',()=>{
  const {sameAttendees}=require('./roster.cjs');
  const a={names:['A','B'],emails:['ab@gmail.com','b@gmail.com']};
  assert.equal(sameAttendees(a,{names:['B','A'],emails:['b@gmail.com','a.b+tag@gmail.com']}),true);
  assert.equal(sameAttendees(a,{names:['A','C'],emails:['ab@gmail.com','c@gmail.com']},false),false);
  assert.equal(sameAttendees(a,{names:['A revised','B'],emails:a.emails}),false);
  assert.equal(sameAttendees(a,{names:['A revised','B'],emails:a.emails},false),true);
});

test('sharded tally preserves legacy counts and rejects unknown or invalid shards',()=>{
  const {collectTallies,tallyKey,TALLY_SHARDS}=require('./awards.cjs');
  const a='00000000-0000-4000-8000-000000000001';
  const doc=(id,votes)=>({id,get:()=>votes});
  assert.deepEqual([...collectTallies([{id:a}],[doc(a,1),doc(tallyKey(a,0),2),doc(tallyKey(a,31),3)])],[[a,6]]);
  assert.throws(()=>collectTallies([{id:a}],[doc(a+'_32',1)]));
  assert.throws(()=>collectTallies([{id:a}],[doc(a+'_01',1)]));
  assert.throws(()=>collectTallies([{id:a}],[doc(a+'_0',-1)]));
  assert.throws(()=>tallyKey(a,TALLY_SHARDS),RangeError);
});
