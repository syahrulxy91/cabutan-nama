const { randomUUID } = require('node:crypto');
const { canonicalEmail } = require('./draw.cjs');
const rosterRef = ref => ref.collection('roster').doc('current');
function buildRoster(names, emails, participation, previous) {
  if (!Array.isArray(participation) || participation.length !== names.length || participation.some(v => typeof v !== 'boolean'))
    throw new RangeError('Tandakan status hadir bagi setiap ahli.');
  const ids = new Map((previous?.members ?? []).map(m => [canonicalEmail(m.email), m.id]));
  return { revision: randomUUID(), members: names.map((name, i) => ({
    id: ids.get(canonicalEmail(emails[i])) ?? randomUUID(), name, email: canonicalEmail(emails[i]), attending: participation[i]
  })) };
}
function attendingRoster(roster) {
  const members = roster.members.filter(m => m.attending);
  return { names: members.map(m => m.name), emails: members.map(m => m.email) };
}
// Compare without treating reordering or Gmail aliases as participation changes.
function sameAttendees(a,b,compareNames=true) {
  if (!Array.isArray(a?.emails) || !Array.isArray(b?.emails) ||
      a.emails.length !== b.emails.length) return false;
  const map = new Map(a.emails.map((email,i)=>[canonicalEmail(email),a.names[i]]));
  return map.size===a.emails.length && b.emails.every((email,i)=>{
    const key=canonicalEmail(email);
    return map.has(key)&&(!compareNames||map.get(key)===b.names[i]);
  });
}
module.exports = { rosterRef, buildRoster, attendingRoster, sameAttendees };
