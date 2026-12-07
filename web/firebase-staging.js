// Staging-only entry point. Intentionally contains no production/emulator fallback.
import { initializeApp } from '@firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from '@firebase/auth';
import { getFunctions, httpsCallable } from '@firebase/functions';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from '@firebase/app-check';
import { isAllowedStagingOrigin } from '../scripts/staging-config.mjs';

const {config,allowedHosts} = __CABUT_STAGING_TARGET__;
if (!isAllowedStagingOrigin(location,allowedHosts)) {
  // Fail closed before initializing any Firebase application.
  const error = new Error('Staging disekat: domain tidak sepadan dengan projek QA.');
  window.cabutFirebase = {
    observe: callback => { callback(null); return ()=>{}; },
    signIn: async ()=>{throw error;},
    signOut: async ()=>{throw error;},
    call: async ()=>{throw error;}
  };
  const panel=document.querySelector('#app');
  if(panel) panel.textContent=error.message;
  throw error;
}
const app = initializeApp(config);
if (__CABUT_STAGING_SITE_KEY__) {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(__CABUT_STAGING_SITE_KEY__),
    isTokenAutoRefreshEnabled: true
  });
}
const auth = getAuth(app);
const functions = getFunctions(app,'asia-southeast1');
const rpc = httpsCallable(functions,'cabutNama');
const google = new GoogleAuthProvider();
google.setCustomParameters({prompt:'select_account'});
window.cabutFirebase = {
  observe: cb=>onAuthStateChanged(auth,cb),
  signIn: ()=>signInWithPopup(auth,google),
  signOut: ()=>signOut(auth),
  call: async (action,data={})=>(await rpc({action,...data})).data
};
