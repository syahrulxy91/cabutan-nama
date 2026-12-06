const { randomUUID, randomInt } = require('node:crypto');
const { clean, norm, canonicalEmail } = require('./draw.cjs');
const { rosterRef } = require('./roster.cjs');
const actions = new Set(['award-get','award-create','award-open','award-close','award-delete-draft','award-vote','award-report']);
const categoryLimit = 20;
const TALLY_SHARDS = 32;
function tallyKey(nomineeId,shard) {
  if (!Number.isInteger(shard)||shard<0||shard>=TALLY_SHARDS) throw new RangeError('Invalid tally shard');
  return nomineeId+'_'+shard;
}
function collectTallies(nominees,docs) {
  const allowed=new Set(nominees.map(n=>n.id)), counts=new Map();
  for(const doc of docs){
    const match=/^([0-9a-f-]{36})_(\d{1,2})$/.exec(doc.id);
    // Also read old, unsharded tallies so existing votes survive upgrade.
    const id=match?match[1]:doc.id;
    if(!allowed.has(id)||(match&&String(Number(match[2]))!==match[2])||(match&&Number(match[2])>=TALLY_SHARDS))
      throw new Error('Invalid tally document');
    const votes=doc.get('votes');
    if(!Number.isSafeInteger(votes)||votes<0)throw new Error('Invalid tally value');
    counts.set(id,(counts.get(id)??0)+votes);
  }
  return counts;
}

function rankResults(nominees, counts, voted) {
  const rows = nominees.map(n => ({ id:n.id, name:n.name, votes:counts.get(n.id) ?? 0 }));
  if (rows.some(r => !Number.isSafeInteger(r.votes) || r.votes < 0) || rows.reduce((sum,r)=>sum+r.votes,0)!==voted)
    throw new Error('Tally integrity failure');
  rows.sort((a,b)=>b.votes-a.votes || a.name.localeCompare(b.name,'ms-MY') || a.id.localeCompare(b.id));
  return rows.map((r,i)=>({ ...r, rank:i && r.votes===rows[i-1].votes ? rows.findIndex(x=>x.votes===r.votes)+1:i+1 }));
}
function readyForResults(eligible, voted) {
  return Number.isInteger(eligible) && eligible > 0 && voted === eligible;
}
function createAwardsHandler({projects,quotas,checkQuota,reserveRead,requireActive,requireOwner,failure,programIdPattern,expiryMillis}) {
  return async function awards(data,user) {
    if (!actions.has(data.action) || typeof data.id!=='string' || !programIdPattern.test(data.id))
      throw failure('invalid-argument','Program atau tindakan tidak sah.');
    const read = data.action==='award-get' || data.action==='award-report';
    if (read) await reserveRead(user);
    else {
      const quota=quotas.doc('write-'+user.uid);
      await quota.firestore.runTransaction(async tx=>tx.set(quota,await checkQuota(tx,quota,Date.now(),60000,60)));
    }
    const ref=projects.doc(data.id), categories=ref.collection('popularAwards');
    // Random shard is independent of voter identity and stable across transaction retries.
    const shard=data.action==='award-vote'?randomInt(TALLY_SHARDS):null;
    return ref.firestore.runTransaction(async tx=>{
      const head=await tx.get(ref);
      if(!head.exists)throw failure('not-found','Program tidak ditemui.');
      const program=head.data(); requireActive(program);
      const ownerView=data.ownerView===true || data.action==='award-report';
      const ownerAction=['award-create','award-open','award-close','award-delete-draft'].includes(data.action);
      if(ownerView||ownerAction)requireOwner(program,user);
      const needsRoster=read||data.action==='award-create'||data.action==='award-open';
      const master=needsRoster?(await tx.get(rosterRef(ref))).data():undefined;
      const email=canonicalEmail(user.email);
      const current=master?.members.find(m=>m.email===email);
      const base={id:ref.id,title:program.title,now:Date.now(),expiresAt:expiryMillis(program)};
      if(data.action==='award-create'){
        if(!master)throw failure('failed-precondition','Sediakan Senarai Induk terlebih dahulu.');
        if(data.rosterRevision!==master.revision)throw failure('failed-precondition','Senarai ahli telah berubah. Muat semula.');
        const name=clean(data.name), description=clean(data.description);
        if(!name||name.length>100||description.length>400||typeof data.selfVote!=='boolean')
          throw failure('invalid-argument','Masukkan nama kategori dan tetapan yang sah.');
        if(!Array.isArray(data.nominees)||data.nominees.length<1||data.nominees.length>master.members.length||
          new Set(data.nominees).size!==data.nominees.length||data.nominees.some(id=>!master.members.some(m=>m.id===id)))
          throw failure('invalid-argument','Pilih sekurang-kurangnya seorang calon yang sah.');
        if(!data.selfVote && data.nominees.length===1 && master.members.some(m=>m.id===data.nominees[0]))
          throw failure('invalid-argument','Sekurang-kurangnya dua calon diperlukan jika undi diri sendiri dilarang.');
        const all=await tx.get(categories);
        if(all.size>=categoryLimit)throw failure('resource-exhausted','Had 20 kategori dicapai.');
        if(all.docs.some(d=>norm(d.get('name'))===norm(name)))throw failure('already-exists','Nama kategori telah digunakan.');
        const nominees=master.members.filter(m=>data.nominees.includes(m.id)).map(({id,name})=>({id,name}));
        requireActive(program);
        tx.create(categories.doc(randomUUID()),{name,description,selfVote:data.selfVote,nominees,rosterRevision:master.revision,status:'DRAFT',createdAt:Date.now()});
        return {ok:true};
      }
      if(read){
        if(data.action==='award-report' && data.categoryId!=='all' && (typeof data.categoryId!=='string'||!programIdPattern.test(data.categoryId)))
          throw failure('invalid-argument','Kategori tidak sah.');
        const target=data.action==='award-report'&&data.categoryId!=='all'?categories.doc(data.categoryId):null;
        const all=target?await tx.get(target):await tx.get(categories);
        const categoryDocs=target?(all.exists?[all]:[]):all.docs;
        const visible=[];
        for(const d of categoryDocs){
          const cat=d.data();
          const summary={id:d.id,name:cat.name,description:cat.description,status:cat.status,selfVote:cat.selfVote};
          if(ownerView){
            const eligible=cat.voters?.length??0;
            const voted=cat.status==='DRAFT'?0:(await tx.get(d.ref.collection('receipts').count())).data().count;
            if(voted>eligible)throw failure('internal','Bilangan undian tidak sepadan dengan senarai pengundi.');
            const complete=readyForResults(eligible,voted);
            const item={...summary,eligible,voted,complete,nominees:cat.nominees,
              rosterStale:cat.status==='DRAFT'&&cat.rosterRevision!==master?.revision};
            if(complete){
              const tallies=await tx.get(d.ref.collection('tallies'));
              try{item.results=rankResults(cat.nominees,collectTallies(cat.nominees,tallies.docs),voted);}
              catch{throw failure('internal','Rekod undian tidak sepadan.');}
            }
            visible.push(item);
          }else{
            if(cat.status==='DRAFT')continue;
            const member=cat.voters?.find(m=>m.email===email);
            if(!member)continue;
            const receipt=await tx.get(d.ref.collection('receipts').doc(member.id));
            visible.push({...summary,voted:receipt.exists,
              nominees:receipt.exists?[]:cat.nominees.filter(n=>cat.selfVote||n.id!==member.id)});
          }
        }
        requireActive(program);
        if(!ownerView&&!current&&!visible.length)throw failure('permission-denied','Gunakan e-mel Google ahli yang didaftarkan.');
        visible.sort((a,b)=>a.name.localeCompare(b.name,'ms-MY')||a.id.localeCompare(b.id));
        if(data.action==='award-report'){
          const selected=data.categoryId==='all'?visible:visible.filter(c=>c.id===data.categoryId);
          if(!selected.length||selected.some(c=>!c.complete))throw failure('failed-precondition','PDF hanya tersedia selepas semua pengundi kategori selesai.');
          return {...base,categories:selected,generatedAt:Date.now()};
        }
        return {...base,categories:visible,hasRoster:Boolean(master),...(ownerView&&master?{members:master.members.map(({id,name,attending})=>({id,name,attending})),rosterRevision:master.revision}:{})};
      }
      if(typeof data.categoryId!=='string'||!programIdPattern.test(data.categoryId))throw failure('invalid-argument','Kategori tidak sah.');
      const categoryRef=categories.doc(data.categoryId), snap=await tx.get(categoryRef);
      if(!snap.exists)throw failure('not-found','Kategori tidak ditemui.');
      const cat=snap.data();
      if(ownerAction){
        if(data.action==='award-delete-draft'){
          if(cat.status!=='DRAFT')throw failure('failed-precondition','Kategori yang pernah dibuka tidak boleh dipadam.');
          tx.delete(categoryRef);return {ok:true};
        }
        if(data.action==='award-open'){
          if(cat.status==='OPEN')return {ok:true};
          if(cat.status==='DRAFT'){
            if(!master||cat.rosterRevision!==master.revision)throw failure('failed-precondition','Senarai ahli berubah. Cipta semula kategori draf.');
            const voters=master.members.map(({id,email})=>({id,email}));
            if(!voters.length)throw failure('failed-precondition','Tiada pengundi berdaftar.');
            requireActive(program);
            tx.update(categoryRef,{status:'OPEN',voters,openedAt:Date.now()});
          }else{
            requireActive(program);tx.update(categoryRef,{status:'OPEN'});
          }
          return {ok:true};
        }
        if(data.action==='award-close'){
          if(cat.status!=='OPEN')throw failure('failed-precondition','Kategori belum dibuka.');
          requireActive(program);tx.update(categoryRef,{status:'CLOSED'});return {ok:true};
        }
      }
      if(data.action!=='award-vote')throw failure('invalid-argument','Tindakan tidak dikenali.');
      const member=cat.voters?.find(m=>m.email===email);
      if(!member)throw failure('permission-denied','Anda tidak layak mengundi kategori ini.');
      const receiptRef=categoryRef.collection('receipts').doc(member.id);
      if((await tx.get(receiptRef)).exists)return {voted:true};
      if(cat.status!=='OPEN')throw failure('failed-precondition','Kategori tidak dibuka.');
      if(data.confirmed!==true||typeof data.nomineeId!=='string'||!cat.nominees.some(n=>n.id===data.nomineeId)||(!cat.selfVote&&data.nomineeId===member.id))
        throw failure('invalid-argument','Pilih calon yang sah dan sahkan undian.');
      const tallyRef=categoryRef.collection('tallies').doc(tallyKey(data.nomineeId,shard));
      const tally=(await tx.get(tallyRef)).data();
      const votes=tally?.votes??0;
      if(!Number.isSafeInteger(votes)||votes<0||votes>=cat.voters.length)throw failure('internal','Rekod undian tidak sah.');
      requireActive(program);
      // No nominee, email, or timestamp in receipt; no voter identity in tally.
      // Both writes commit atomically. Do not log nomination or ballot payload.
      tx.create(receiptRef,{voted:true});
      tx.set(tallyRef,{votes:votes+1});
      return {voted:true};
    },read?{readOnly:true}:data.action==='award-vote'?{maxAttempts:7}:undefined);
  };
}
module.exports={actions,rankResults,readyForResults,createAwardsHandler,collectTallies,tallyKey,TALLY_SHARDS};
