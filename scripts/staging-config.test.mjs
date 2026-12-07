import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStagingConfig, isAllowedStagingOrigin } from './staging-config.mjs';
const projectId='cabutan-nama-staging';
const fixture={projectId,apiKey:'AIza'+'A'.repeat(35),authDomain:projectId+'.firebaseapp.com',
  messagingSenderId:'123456789',appId:'1:123456789:web:abc123',storageBucket:projectId+'.firebasestorage.app'};
test('explicit staging project and default domains accepted',()=>{
  const target=validateStagingConfig(fixture,projectId);
  assert.equal(target.site,projectId);
  assert.deepEqual(target.allowedHosts,[projectId+'.web.app',projectId+'.firebaseapp.com']);
});
test('no implicit environment or production project accepted',()=>{
  for(const id of [undefined,'','cabutan-nama','demo-cabutan-nama','unrelated-staging','cabutan-nama-staging-'])
    assert.throws(()=>validateStagingConfig(fixture,id));
});
test('different approved project cannot use another Firebase config',()=>{
  assert.throws(()=>validateStagingConfig(fixture,projectId+'-2'));
  assert.throws(()=>validateStagingConfig({...fixture,projectId:'cabutan-nama'},projectId));
});
test('production project number or mismatched Web app ID rejected',()=>{
  assert.throws(()=>validateStagingConfig({...fixture,messagingSenderId:'647007113305',appId:'1:647007113305:web:abcd'},projectId));
  assert.throws(()=>validateStagingConfig({...fixture,appId:'1:999:web:abcd'},projectId));
});
test('wrong Auth domain, bucket and invalid API key rejected',()=>{
  assert.throws(()=>validateStagingConfig({...fixture,authDomain:'cabutan-nama.firebaseapp.com'},projectId));
  assert.throws(()=>validateStagingConfig({...fixture,storageBucket:'cabutan-nama.firebasestorage.app'},projectId));
  assert.throws(()=>validateStagingConfig({...fixture,apiKey:'demo-key'},projectId));
});
test('only exact approved HTTPS staging hosts allowed',()=>{
  const {allowedHosts}=validateStagingConfig(fixture,projectId);
  for(const hostname of allowedHosts)assert.equal(isAllowedStagingOrigin({protocol:'https:',hostname,port:''},allowedHosts),true);
  for(const hostname of ['cabutan-nama.web.app','127.0.0.1','localhost',projectId+'.web.app.evil.test','evil.test'])
    assert.equal(isAllowedStagingOrigin({protocol:'https:',hostname,port:''},allowedHosts),false);
  assert.equal(isAllowedStagingOrigin({protocol:'http:',hostname:allowedHosts[0],port:''},allowedHosts),false);
  assert.equal(isAllowedStagingOrigin({protocol:'https:',hostname:allowedHosts[0],port:'8080'},allowedHosts),false);
});
