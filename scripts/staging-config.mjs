// Pure validation. No Firebase calls and no production fallback.
const PRODUCTION_NUMBER = '647007113305';
const PROJECT_PATTERN = /^cabutan-nama-staging(?:-[a-z0-9]+)*$/;
const APP_ID = /^1:(\d+):web:[0-9a-f]+$/i;
export function validateStagingConfig(raw, expectedProjectId) {
  if (typeof expectedProjectId !== 'string' || expectedProjectId.length > 30 ||
      !PROJECT_PATTERN.test(expectedProjectId))
    throw Error('Provide an explicitly approved CabutNama staging project ID.');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      raw.projectId !== expectedProjectId)
    throw Error('Firebase staging configuration does not match the approved project.');
  const {projectId,apiKey,authDomain,messagingSenderId,appId,storageBucket} = raw;
  if (typeof apiKey !== 'string' || !/^AIza[A-Za-z0-9_-]{35}$/.test(apiKey))
    throw Error('A valid Firebase web API key is required.');
  if (authDomain !== projectId+'.firebaseapp.com')
    throw Error('Only the approved default staging Auth domain is allowed.');
  const appMatch = typeof appId === 'string' ? APP_ID.exec(appId) : null;
  if (typeof messagingSenderId !== 'string' || !/^\d+$/.test(messagingSenderId) ||
      messagingSenderId === PRODUCTION_NUMBER || !appMatch || appMatch[1] !== messagingSenderId)
    throw Error('Staging project number and Web app ID must match and must not be production.');
  if (storageBucket !== undefined &&
      storageBucket !== projectId+'.firebasestorage.app' &&
      storageBucket !== projectId+'.appspot.com')
    throw Error('Storage bucket must belong to staging.');
  const config = {projectId,apiKey,authDomain,messagingSenderId,appId};
  if (storageBucket !== undefined) config.storageBucket = storageBucket;
  return {config,site:projectId,allowedHosts:[projectId+'.web.app',projectId+'.firebaseapp.com']};
}
export function isAllowedStagingOrigin(location, allowedHosts) {
  return location?.protocol === 'https:' &&
    (!location.port || location.port === '443') &&
    Array.isArray(allowedHosts) && allowedHosts.includes(location.hostname);
}
