import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {initializeApp,deleteApp} from '@firebase/app';
import {connectAuthEmulator,getAuth,GoogleAuthProvider,signInWithCredential} from '@firebase/auth';
import {connectFunctionsEmulator,getFunctions,httpsCallable} from '@firebase/functions';
const apps=[];
async function client(n,authenticated=true){
  const app=initializeApp({projectId:'demo-cabutan-nama',apiKey:'demo-key'},'award-test-'+n);apps.push(app);
  const auth=getAuth(app);
  connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  if(authenticated)await signInWithCredential(auth,GoogleAuthProvider.credential(JSON.stringify({sub:'award-uid-'+n,email:'award-'+n+'@example.test',email_verified:true})));
  const fn=getFunctions(app,'asia-southeast1');connectFunctionsEmulator(fn,'127.0.0.1',5001);
  const call=httpsCallable(fn,'cabutNama');
  return {call:async(action,data={})=>(await call({action,responseVersion:2,...data})).data,token:()=>auth.currentUser.getIdToken()};
}
try{
  const [owner,a,b,outsider,anonymous]=await Promise.all([client(0),client(1),client(2),client(3),client(4,false)]);
  const names=['Penyelaras','Aina','Badrul'],emails=[0,1,2].map(i=>'award-'+i+'@example.test');
  const {id}=await owner.call('create-master',{title:'QA awards',names,emails,participation:[false,true,true]});
  const own=async()=>owner.call('award-get',{id,ownerView:true});
  const view=async client=>client.call('award-get',{id});
  const gift=await owner.call('get',{id,ownerView:true});
  assert.deepEqual(gift.names,['Aina','Badrul']);
  assert.equal(gift.masterRoster.length,3);
  const seats=await owner.call('seat-get',{id,ownerView:true});
  assert.deepEqual(seats.names,['Aina','Badrul']);
  await assert.rejects(owner.call('get',{id}),{code:'functions/permission-denied'});
  await assert.rejects(anonymous.call('award-get',{id}),{code:'functions/unauthenticated'});
  await assert.rejects(outsider.call('award-get',{id}),{code:'functions/permission-denied'});
  await assert.rejects(a.call('award-get',{id,ownerView:true}),{code:'functions/permission-denied'});
  const roster=await own();
  const draft={id,name:'Paling Popular',description:'Ujian',nominees:roster.members.map(m=>m.id),selfVote:false,rosterRevision:roster.rosterRevision};
  await assert.rejects(a.call('award-create',draft),{code:'functions/permission-denied'});
  await owner.call('award-create',draft);
  await owner.call('award-create',{...draft,name:'Paling Ceria',selfVote:true});
  const drafts=await own();
  const first=drafts.categories.find(c=>c.name==='Paling Popular').id, second=drafts.categories.find(c=>c.name==='Paling Ceria').id;
  assert.equal((await view(a)).categories.length,0);
  await owner.call('award-open',{id,categoryId:first});
  await owner.call('award-open',{id,categoryId:second});
  const status=(await own()).categories.find(c=>c.id===first);
  assert.equal(status.eligible,3);assert.equal(status.voted,0);
  assert.equal(Object.hasOwn(status,'results'),false);
  await assert.rejects(owner.call('award-report',{id,categoryId:first}),{code:'functions/failed-precondition'});
  await assert.rejects(a.call('award-report',{id,categoryId:first}),{code:'functions/permission-denied'});
  const memberByName=new Map(roster.members.map(m=>[m.name,m.id]));
  const vote=(c,categoryId,nomineeId)=>c.call('award-vote',{id,categoryId,nomineeId,confirmed:true});
  await assert.rejects(vote(a,first,memberByName.get('Aina')),{code:'functions/invalid-argument'});
  await assert.rejects(vote(outsider,first,memberByName.get('Aina')),{code:'functions/permission-denied'});
  await Promise.all(Array.from({length:4},()=>vote(a,first,memberByName.get('Badrul'))));
  let summary=(await own()).categories.find(c=>c.id===first);
  assert.equal(summary.voted,1);assert.equal(Object.hasOwn(summary,'results'),false);
  const aView=(await view(a)).categories.find(c=>c.id===first);
  assert.equal(aView.voted,true);assert.deepEqual(aView.nominees,[]);
  assert.equal(Object.hasOwn(aView,'results'),false);
  await vote(a,first,memberByName.get('Penyelaras')); // replay cannot change choice
  await vote(b,first,memberByName.get('Aina'));
  summary=(await own()).categories.find(c=>c.id===first);
  assert.equal(summary.voted,2);assert.equal(summary.complete,false);assert.equal(Object.hasOwn(summary,'results'),false);
  await assert.rejects(owner.call('award-report',{id,categoryId:first}),{code:'functions/failed-precondition'});
  // Coordinator is absent from the event but remains eligible for awards.
  await vote(owner,first,memberByName.get('Aina'));
  summary=(await own()).categories.find(c=>c.id===first);
  assert.equal(summary.voted,3);assert.equal(summary.complete,true);
  assert.equal(summary.results[0].name,'Aina');assert.equal(summary.results[0].votes,2);
  assert.equal(summary.results.find(r=>r.name==='Penyelaras').votes,0);
  const report=await owner.call('award-report',{id,categoryId:first});
  assert.equal(report.categories.length,1);
  assert.deepEqual(report.categories[0].results,summary.results);
  await assert.rejects(owner.call('award-report',{id,categoryId:'all'}),{code:'functions/failed-precondition'});
  const finalUser=await view(b);
  assert.ok(finalUser.categories.every(c=>!Object.hasOwn(c,'results')&&!Object.hasOwn(c,'eligible')));
  await owner.call('award-close',{id,categoryId:second});
  await assert.rejects(vote(a,second,memberByName.get('Aina')),{code:'functions/failed-precondition'});
  await owner.call('award-open',{id,categoryId:second});
  // Roster updates change gift participants but not an open award electorate.
  await owner.call('replace-master',{id,revision:gift.revision,masterRevision:gift.masterRevision,names:[...names,'Ahli Baharu'],emails:[...emails,'award-3@example.test'],participation:[false,true,true,false]});
  assert.equal((await owner.call('get',{id,ownerView:true})).revision,gift.revision,'absent-only addition must not reset gift round');
  assert.equal((await own()).categories.find(c=>c.id===second).eligible,3);
  await assert.rejects(vote(outsider,second,memberByName.get('Aina')),{code:'functions/permission-denied'});
  await Promise.all([vote(a,second,memberByName.get('Aina')),vote(b,second,memberByName.get('Badrul')),vote(owner,second,memberByName.get('Penyelaras'))]);
  const all=await owner.call('award-report',{id,categoryId:'all'});
  assert.equal(all.categories.length,2);
  assert.deepEqual(all.categories.find(c=>c.id===second).results.map(r=>r.rank),[1,1,1]);
  const updated=await owner.call('get',{id,ownerView:true});
  await owner.call('seat-configure',{id,revision:updated.revision,mode:'RANDOM_DRAW',tables:1,chairs:2});
  await assert.rejects(owner.call('replace-master',{id,revision:updated.revision,masterRevision:updated.masterRevision,names:[...names,'Ahli Baharu'],emails:[...emails,'award-3@example.test'],participation:[false,true,false,true]}),{code:'functions/failed-precondition'});
  await assert.rejects(owner.call('replace-master',{id,revision:updated.revision,masterRevision:'stale',names:[...names,'Ahli Baharu'],emails:[...emails,'award-3@example.test'],participation:[false,true,true,false]}),{code:'functions/failed-precondition'});
  await owner.call('reset',{id,revision:updated.revision});
  assert.equal((await own()).categories.find(c=>c.id===first).voted,3);
  await assert.rejects(owner.call('award-delete-draft',{id,categoryId:first}),{code:'functions/failed-precondition'});
  const direct=await fetch('http://127.0.0.1:8080/v1/projects/demo-cabutan-nama/databases/(default)/documents/cabutNamaPrograms/'+id+'/popularAwards/'+first,{headers:{Authorization:'Bearer '+await a.token()}});
  assert.equal(direct.status,403);
  // The Admin SDK reads synthetic test data only, verifying no explicit voter-candidate link.
  const req=createRequire(new URL('../functions/package.json',import.meta.url));
  const {initializeApp:adminInit,deleteApp:adminDelete}=req('firebase-admin/app');
  const {getFirestore}=req('firebase-admin/firestore');
  process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';
  const admin=adminInit({projectId:'demo-cabutan-nama'},'award-admin-test');
  try{
    const cat=getFirestore(admin).collection('cabutNamaPrograms').doc(id).collection('popularAwards').doc(first);
    const receipts=await cat.collection('receipts').get(),tallies=await cat.collection('tallies').get();
    assert.equal(receipts.size,3);
    assert.ok(receipts.docs.every(d=>JSON.stringify(d.data())===JSON.stringify({voted:true})));
    assert.ok(tallies.docs.every(d=>Object.keys(d.data()).join(',')==='votes'));
    assert.equal(tallies.docs.reduce((n,d)=>n+d.get('votes'),0),3);
  }finally{await adminDelete(admin);}
  console.log('PASS: roster split, authorization, immutable voting, 100% result gate, PDF data gate, ties, roster/reset isolation, secret aggregate storage.');
}finally{await Promise.all(apps.map(deleteApp));}
