const { randomInt, randomBytes } = require('node:crypto');
const { canonicalEmail } = require('./draw.cjs');

const actions = new Set(['seat-get','seat-configure','seat-draw','seat-confirm','seat-checkin','seat-qr','seat-revoke-qr']);
const tokenPattern = /^[A-Za-z0-9_-]{32}$/;
const QR_DURATION = 8 * 60 * 60 * 1000;

function makePlan(count, tables, chairs, mode, assignments, pick = randomInt) {
  if (!Number.isInteger(count) || count < 1 || count > 250 ||
      !Number.isInteger(tables) || tables < 1 || tables > 250 ||
      !Number.isInteger(chairs) || chairs < 1 || chairs > 50 ||
      tables * chairs < count || tables * chairs > 2500) throw new RangeError('Kapasiti tempat duduk tidak sah atau tidak mencukupi.');
  if (mode === 'RANDOM_DRAW') {
    const pool = Array.from({ length: tables * chairs }, (_, i) => i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = pick(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count).map(i => ({ table: Math.floor(i / chairs) + 1, chair: i % chairs + 1 }));
  }
  if (mode !== 'PRE_ASSIGNED' || !Array.isArray(assignments) || assignments.length !== count)
    throw new RangeError('Pilih satu kaedah dan lengkapkan semua penempatan.');
  const seen = new Set();
  return assignments.map(seat => {
    const { table, chair } = seat ?? {};
    const key = table + ':' + chair;
    if (!Number.isInteger(table) || table < 1 || table > tables ||
        !Number.isInteger(chair) || chair < 1 || chair > chairs || seen.has(key))
      throw new RangeError('Nombor meja dan kerusi tidak sah atau bertindih.');
    seen.add(key);
    return { table, chair };
  });
}

function validQr(session, token, now) {
  return session.mode === 'PRE_ASSIGNED' && typeof token === 'string' && tokenPattern.test(token) &&
    session.qr?.token === token && now < session.qr.expiresAt;
}

function participantResult(session, row, record, now) {
  if (!record) return null;
  const checkedIn = session.mode === 'PRE_ASSIGNED';
  const visible = checkedIn || now >= record.revealAt;
  return {
    row, name: session.names[row], seat: visible ? session.plan[row] : null,
    status: checkedIn || record.confirmedAt != null || now >= record.confirmBy ? 'confirmed' : 'pending',
    ...(checkedIn ? { attendanceAt: record.attendanceAt } : { revealAt: record.revealAt, confirmBy: record.confirmBy })
  };
}

function createSeatingHandler({ projects, quotas, checkQuota, reserveRead, requireActive, requireOwner, failure, programIdPattern, expiryMillis }) {
  return async function seating(data, user) {
    if (!actions.has(data.action)) throw failure('invalid-argument', 'Tindakan tempat duduk tidak dikenali.');
    if (typeof data.id !== 'string' || !programIdPattern.test(data.id)) throw failure('not-found', 'Program tidak ditemui.');
    const read = data.action === 'seat-get';
    if (read) await reserveRead(user);
    else {
      // Reserve separately, so rejected requests also consume quota.
      const quota = quotas.doc('write-' + user.uid);
      await quota.firestore.runTransaction(async tx => {
        tx.set(quota, await checkQuota(tx, quota, Date.now(), 60000, 60));
      });
    }
    const ref = projects.doc(data.id);
    const sessionRef = ref.collection('seatingSessions').doc('current');
    return ref.firestore.runTransaction(async tx => {
      const head = await tx.get(ref);
      if (!head.exists) throw failure('not-found', 'Program tidak ditemui.');
      const program = head.data();
      requireActive(program);
      const ownerView = data.ownerView === true;
      const ownerAction = ['seat-configure','seat-qr','seat-revoke-qr'].includes(data.action);
      if (ownerView || ownerAction) requireOwner(program, user);
      const session = (await tx.get(sessionRef)).data();
      let now = Date.now();
      const base = { id: ref.id, title: program.title, now, expiresAt: expiryMillis(program) };
      if (!session) {
        if (!ownerView && !ownerAction) {
          if (!read) throw failure('failed-precondition', 'Modul tempat duduk belum dibuka.');
          const current = (await tx.get(ref.collection('rounds').doc(program.round))).data();
          if (current.emails && !current.emails.some(email => canonicalEmail(email) === canonicalEmail(user.email)))
            throw failure('permission-denied', 'Gunakan e-mel Google yang didaftarkan oleh urusetia.');
          requireActive(program);
          return { ...base, mode: null };
        }
        const round = (await tx.get(ref.collection('rounds').doc(program.round))).data();
        if (read) return { ...base, mode: null, revision: program.round, names: round.names, needsEmails: !round.emails };
        if (data.action !== 'seat-configure' || data.revision !== program.round)
          throw failure('failed-precondition', 'Senarai peserta telah berubah. Muat semula.');
        const emails = round.emails ?? data.emails;
        if (!Array.isArray(emails) || emails.length !== round.names.length ||
            emails.some(email => typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email.trim())) ||
            new Set(emails.map(canonicalEmail)).size !== emails.length)
          throw failure('invalid-argument', 'Setiap peserta mesti mempunyai e-mel Google berdaftar yang unik.');
        let plan;
        try { plan = makePlan(round.names.length, data.tables, data.chairs, data.mode, data.assignments); }
        catch (error) { if (error instanceof RangeError) throw failure('invalid-argument', error.message); throw error; }
        requireActive(program);
        tx.create(sessionRef, { mode: data.mode, tables: data.tables, chairs: data.chairs,
          names: round.names, emails: emails.map(canonicalEmail), plan, startedAt: now, sourceRound: program.round });
        return { ok: true };
      }
      if (data.action === 'seat-configure') throw failure('failed-precondition', 'Kaedah dan penempatan sudah dikunci.');
      if (ownerAction) {
        if (session.mode !== 'PRE_ASSIGNED') throw failure('failed-precondition', 'QR tidak tersedia dalam mod cabutan.');
        requireActive(program);
        if (data.action === 'seat-revoke-qr') {
          tx.update(sessionRef, { qr: null });
          return { ok: true };
        }
        const qr = { token: randomBytes(24).toString('base64url'), expiresAt: Math.min(now + QR_DURATION, expiryMillis(program) ?? Infinity) };
        tx.update(sessionRef, { qr });
        return { ok: true };
      }
      const records = sessionRef.collection('records');
      if (read && ownerView) {
        const docs = await tx.get(records);
        now = Date.now(); base.now = now; requireActive(program);
        const byRow = new Map(docs.docs.map(doc => [Number(doc.id), doc.data()]));
        return { ...base, mode: session.mode, tables: session.tables, chairs: session.chairs,
          qr: session.mode === 'PRE_ASSIGNED' && session.qr?.expiresAt > now ? session.qr : null,
          rows: session.names.map((name, row) => {
            const record = byRow.get(row);
            return { row, name, seat: session.mode === 'PRE_ASSIGNED' || record ? session.plan[row] : null,
              result: participantResult(session, row, record, now) };
          }) };
      }
      const row = session.emails.indexOf(canonicalEmail(user.email));
      if (row < 0) throw failure('permission-denied', 'Gunakan e-mel Google yang didaftarkan untuk tempat duduk.');
      const recordRef = records.doc(String(row));
      const record = (await tx.get(recordRef)).data();
      now = Date.now();
      base.now = now;
      requireActive(program);
      if (record && record.uid !== user.uid) throw failure('permission-denied', 'Nama ini telah disahkan dengan akaun lain.');
      const view = saved => ({ ...base, mode: session.mode, row, name: session.names[row],
        qrValid: validQr(session, data.token, now), result: participantResult(session, row, saved, now) });
      if (read) return view(record);
      if (data.action === 'seat-draw' && session.mode !== 'RANDOM_DRAW' ||
          data.action === 'seat-confirm' && session.mode !== 'RANDOM_DRAW' ||
          data.action === 'seat-checkin' && session.mode !== 'PRE_ASSIGNED')
        throw failure('failed-precondition', 'Tindakan tidak dibenarkan dalam kaedah ini.');
      requireActive(program);
      if (data.action === 'seat-confirm') {
        if (!record || now < record.revealAt) throw failure('failed-precondition', 'Tunggu keputusan dipaparkan.');
        if (record.confirmedAt == null && now < record.confirmBy) {
          const saved = { ...record, confirmedAt: now };
          tx.set(recordRef, saved);
          return view(saved);
        }
        return view(record);
      }
      if (data.row !== row || data.expectedName !== session.names[row] || data.confirmed !== true)
        throw failure('permission-denied', 'Pilih dan sahkan nama anda sendiri.');
      // A completed action is idempotent, including a retry after QR expiry.
      if (record) return view(record);
      if (data.action === 'seat-checkin' && !validQr(session, data.token, now))
        throw failure('failed-precondition', 'Imbas QR kehadiran yang masih sah.');
      const saved = data.action === 'seat-checkin'
        ? { uid: user.uid, attendanceAt: now, confirmedAt: now }
        : { uid: user.uid, revealAt: now + 2000, confirmBy: now + 12000, confirmedAt: null };
      tx.create(recordRef, saved);
      return view(saved);
    });
  };
}
module.exports = { actions, makePlan, validQr, participantResult, createSeatingHandler };
