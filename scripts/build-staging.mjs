import { build } from 'esbuild';
import { access, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { validateStagingConfig } from './staging-config.mjs';

// Staging artefacts are always separate from dist/ and firebase.json.
// Refuse to reuse an old output directory/config after a failed or stale build.
const out='dist-staging', generated='firebase.staging.generated.json';
const configPath=process.env.CABUT_STAGING_CONFIG_FILE;
const approved=process.env.CABUT_STAGING_PROJECT_ID;
if(!configPath) throw Error('Set CABUT_STAGING_CONFIG_FILE to the approved Firebase web config JSON.');
const target=validateStagingConfig(JSON.parse(await readFile(configPath,'utf8')),approved);
const productionSource=await readFile('web/firebase.js','utf8');
const productionKey=/apiKey:\s*['"](AIza[A-Za-z0-9_-]{35})['"]/.exec(productionSource)?.[1];
if(!productionKey||target.config.apiKey===productionKey)
  throw Error('Cannot establish isolation from the production Firebase API key.');
const siteKey=process.env.CABUT_STAGING_APP_CHECK_SITE_KEY??'';
if(siteKey && !/^[A-Za-z0-9_-]{20,200}$/.test(siteKey))throw Error('Invalid staging App Check site key format.');
for(const path of [out,generated]){
  try {await access(path);} catch(e){if(e.code==='ENOENT')continue;throw e;}
  throw Error('Existing staging output: '+path+'. Use a clean isolated checkout.');
}
const staticFiles=['app.js','awards-pdf.mjs','fonts','index.html','qr-license.txt','qr.js','roster-import.mjs','style.css'];
await mkdir(out);
for(const file of staticFiles)await cp('dist/'+file,out+'/'+file,{recursive:true});
const original=await readFile('dist/index.html','utf8');
const html=original.replace(/<link rel="preconnect" href="https:\/\/asia-southeast1-cabutan-nama\.cloudfunctions\.net" crossorigin>/,
  '<link rel="preconnect" href="https://asia-southeast1-'+target.site+'.cloudfunctions.net" crossorigin>')
  .replace('<title>Cabut Nama</title>','<title>Cabut Nama — STAGING QA</title>')
  .replace('<span>Cabutan hadiah</span>','<span>STAGING QA — DATA SINTETIK SAHAJA</span>');
if(html.includes('asia-southeast1-cabutan-nama.cloudfunctions.net') || !html.includes('STAGING QA — DATA SINTETIK SAHAJA'))
  throw Error('Staging HTML isolation failed.');
await writeFile(out+'/index.html',html);
await build({
  entryPoints:['web/firebase-staging.js'],bundle:true,platform:'browser',format:'iife',minify:true,
  outfile:out+'/firebase.js',
  define:{__CABUT_STAGING_TARGET__:JSON.stringify(target),__CABUT_STAGING_SITE_KEY__:JSON.stringify(siteKey)}
});
const source='node_modules/pdfjs-dist', pdf=out+'/pdfjs-build';
await mkdir(pdf,{recursive:true});
for(const file of ['pdf.min.mjs','pdf.worker.min.mjs'])await cp(source+'/build/'+file,pdf+'/'+file);
await cp(source+'/LICENSE',pdf+'/LICENSE');
for(const folder of ['cmaps','standard_fonts'])await cp(source+'/'+folder,pdf+'/'+folder,{recursive:true});
const firebase=JSON.parse(await readFile('firebase.json','utf8'));
firebase.hosting={...firebase.hosting,public:out,site:target.site};
await writeFile(generated,JSON.stringify(firebase,null,2)+'\n',{flag:'wx'});
console.log('STAGING BUILD ONLY: '+target.site+' | App Check configured: '+Boolean(siteKey));
console.log('No Firebase deployment or project creation performed.');
