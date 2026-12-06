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
module.exports = { rosterRef, buildRoster, attendingRoster };
