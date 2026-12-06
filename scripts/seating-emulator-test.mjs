import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from '@firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from '@firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from '@firebase/functions';

const apps=[];
const config={projectId:'demo-cabutan-nama',apiKey:'demo-key'};
async function client(n,authEnabled=true){
  const app=initializeApp(config,'seat-test-'+n);apps.push(app);
  const auth=getAuth(app);connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  if(authEnabled)await signInWithCredential(auth,GoogleAuthProvider.credential(JSON.stringify({sub:'seating-'+n,email:'seat-'+n+'@example.test',email_verified:true})));
  const functions=getFunctions(app,'asia-southeast1');connectFunctionsEmulator(functions,'127.0.0.1',5001);
  const rpc=httpsCallable(functions,'cabutNama');
  return {call:async(action,data={})=>(await rpc({action,responseVersion:2,...data})).data,token:()=>auth.currentUser.getIdToken()};
}
try{
  const [owner,a,b,outsider,anonymous]=await Promise.all([client(0),client(1),client(2),client(3),client(4,false)]);
  const names=['Aina','Badrul'],emails=['seat-1@example.test','seat-2@example.test'];
  const newProgram=async()=>{
    const {id}=await owner.call('create-restricted',{title:'Seating emulator test',names,emails});
    const draft=await owner.call('seat-get',{id,ownerView:true});
    return {id,revision:draft.revision,tables:1,chairs:2};
  };
  const draw=await newProgram();
  await assert.rejects(anonymous.call('seat-get',{id:draw.id}),{code:'functions/unauthenticated'});
  await assert.rejects(outsider.call('seat-get',{id:draw.id}),{code:'functions/permission-denied'});
  await assert.rejects(a.call('seat-configure',{...draw,mode:'RANDOM_DRAW'}),{code:'functions/permission-denied'});
  await owner.call('seat-configure',{...draw,mode:'RANDOM_DRAW'});
  await assert.rejects(owner.call('seat-configure',{...draw,mode:'PRE_ASSIGNED'}),{code:'functions/failed-precondition'});
  await assert.rejects(owner.call('seat-qr',{id:draw.id}),{code:'functions/failed-precondition'});
  await assert.rejects(a.call('seat-checkin',{id:draw.id,row:0,expectedName:'Aina',confirmed:true}),{code:'functions/failed-precondition'});
  await assert.rejects(a.call('seat-draw',{id:draw.id,row:1,expectedName:'Badrul',confirmed:true}),{code:'functions/permission-denied'});
  const requests=[a,b,a].map((c,i)=>c.call('seat-draw',{id:draw.id,row:i%2,expectedName:names[i%2],confirmed:true}));
  const results=await Promise.all(requests);
  assert.equal(results[0].result.revealAt,results[2].result.revealAt);
  for(const v of results){if(v.now<v.result.revealAt)assert.equal(v.result.seat,null);}
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,Math.max(...results.map(v=>v.result.revealAt))-Date.now())+100));
  const drawn=await Promise.all([a,b].map(c=>c.call('seat-get',{id:draw.id})));
  assert.notDeepEqual(drawn[0].result.seat,drawn[1].result.seat);
  assert.equal((await a.call('seat-confirm',{id:draw.id})).result.status,'confirmed');
  const drawOwner=await owner.call('seat-get',{id:draw.id,ownerView:true});
  assert.equal(drawOwner.qr,null);
  assert.ok(drawOwner.rows.every(r=>!r.result||!Object.hasOwn(r.result,'attendanceAt')));

  const assigned=await newProgram();
  const assignments=[{table:1,chair:1},{table:1,chair:2}];
  await assert.rejects(owner.call('seat-configure',{...assigned,mode:'PRE_ASSIGNED',assignments:[assignments[0],assignments[0]]}),{code:'functions/invalid-argument'});
  await owner.call('seat-configure',{...assigned,mode:'PRE_ASSIGNED',assignments});
  const before=await a.call('seat-get',{id:assigned.id});
  assert.equal(before.result,null);assert.equal(before.qrValid,false);
  assert.equal(Object.hasOwn(before,'rows'),false);assert.equal(Object.hasOwn(before,'plan'),false);
  const check={id:assigned.id,row:0,expectedName:'Aina',confirmed:true};
  await assert.rejects(a.call('seat-checkin',check),{code:'functions/failed-precondition'});
  await assert.rejects(a.call('seat-qr',{id:assigned.id}),{code:'functions/permission-denied'});
  await assert.rejects(a.call('seat-draw',check),{code:'functions/failed-precondition'});
  await owner.call('seat-qr',{id:assigned.id});
  const first=(await owner.call('seat-get',{id:assigned.id,ownerView:true})).qr.token;
  await owner.call('seat-qr',{id:assigned.id});
  const second=(await owner.call('seat-get',{id:assigned.id,ownerView:true})).qr.token;
  assert.notEqual(first,second);
  await assert.rejects(a.call('seat-checkin',{...check,token:first}),{code:'functions/failed-precondition'});
  const scanned=await a.call('seat-get',{id:assigned.id,token:second});
  assert.equal(scanned.qrValid,true);assert.equal(scanned.result,null);
  await assert.rejects(a.call('seat-checkin',{...check,token:second,row:1,expectedName:'Badrul'}),{code:'functions/permission-denied'});
  const duplicate=await Promise.all([a,a,a].map(c=>c.call('seat-checkin',{...check,token:second})));
  assert.ok(duplicate.every(v=>v.result.attendanceAt===duplicate[0].result.attendanceAt));
  assert.deepEqual(duplicate[0].result.seat,assignments[0]);
  await owner.call('seat-revoke-qr',{id:assigned.id});
  await assert.rejects(b.call('seat-checkin',{id:assigned.id,row:1,expectedName:'Badrul',confirmed:true,token:second}),{code:'functions/failed-precondition'});
  const replay=await a.call('seat-checkin',{...check,token:second});
  assert.equal(replay.result.attendanceAt,duplicate[0].result.attendanceAt);
  await owner.call('reset',{id:assigned.id,revision:assigned.revision});
  const afterReset=await owner.call('seat-get',{id:assigned.id,ownerView:true});
  assert.equal(afterReset.rows.filter(r=>r.result?.attendanceAt!=null).length,1);
  assert.deepEqual(afterReset.rows.map(r=>r.seat),assignments);
  const direct=await fetch('http://127.0.0.1:8080/v1/projects/demo-cabutan-nama/databases/(default)/documents/cabutNamaPrograms/'+assigned.id+'/seatingSessions/current',{headers:{Authorization:'Bearer '+await a.token()}});
  assert.equal(direct.status,403);

  await owner.call('seat-qr',{id:assigned.id});
  const expires=(await owner.call('seat-get',{id:assigned.id,ownerView:true})).qr;
  const req=createRequire(new URL('../functions/package.json',import.meta.url));
  const {initializeApp:adminInit,deleteApp:adminDelete}=req('firebase-admin/app');
  const {getFirestore}=req('firebase-admin/firestore');
  process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';
  const admin=adminInit({projectId:'demo-cabutan-nama'},'seat-admin');
  try{
    await getFirestore(admin).collection('cabutNamaPrograms').doc(assigned.id).collection('seatingSessions').doc('current').update({'qr.expiresAt':Date.now()-1});
  }finally{await adminDelete(admin);}
  await assert.rejects(b.call('seat-checkin',{id:assigned.id,row:1,expectedName:'Badrul',confirmed:true,token:expires.token}),{code:'functions/failed-precondition'});
  console.log('LULUS: seating mode, authorization, unique random draw, reveal, QR rotation/revocation/expiry, concurrent idempotent attendance, gift reset isolation, direct Firestore deny.');
}finally{await Promise.all(apps.map(deleteApp));}
