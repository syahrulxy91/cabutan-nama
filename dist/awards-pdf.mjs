// Raster A4 PDF with browser-rendered Unicode text.
const W=1240,H=1754,margin=88;
const encoder=new TextEncoder();
const dateFormat=new Intl.DateTimeFormat('ms-MY',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'});
const fontFamily='"Cabut PDF Tamil", system-ui, sans-serif';
const tamil=/[\u0B80-\u0BFF]/u;
let tamilFont;

async function loadReportFont(report){
  const hasTamil=tamil.test(report.title)||report.categories.some(category=>
    tamil.test(category.name)||category.results.some(result=>tamil.test(result.name)));
  if(!hasTamil||tamilFont?.status==='loaded')return;
  const source=new URL('./fonts/noto-sans-tamil-v5.3.1.woff2',import.meta.url);
  tamilFont??=new FontFace('Cabut PDF Tamil',`url("${source.href}")`,{weight:'100 900',unicodeRange:'U+0B80-0BFF'});
  try{
    document.fonts.add(await tamilFont.load());
  }catch{
    tamilFont=undefined;
    throw Error('Fon Tamil untuk laporan tidak dapat dimuatkan. Cuba lagi.');
  }
}
function writeWrapped(ctx,text,x,y,maxWidth,lineHeight){
  let line='',lines=[];
  for(const word of String(text??'').split(/\s+/u)){
    if(!word)continue;
    const next=line?line+' '+word:word;
    if(ctx.measureText(next).width<=maxWidth){line=next;continue;}
    if(line)lines.push(line);
    line='';
    for(const char of word){
      if(line&&ctx.measureText(line+char).width>maxWidth){lines.push(line);line=char;}
      else line+=char;
    }
  }
  if(line)lines.push(line);
  for(const part of lines){ctx.fillText(part,x,y);y+=lineHeight;}
  return y;
}
function text(ctx,value,x,y,size=26,color='#17201c',weight=400){
  ctx.fillStyle=color;ctx.font=weight+' '+size+'px '+fontFamily;ctx.fillText(String(value),x,y);
}
function box(ctx,x,y,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}
function pageHeader(ctx,report,c,page){
  box(ctx,0,0,W,H,'#fff');
  box(ctx,0,0,W,260,'#17201c');
  box(ctx,0,252,W,8,'#b49145');
  text(ctx,'CABUTNAMA  |  SULIT',margin,70,24,'#e5c479',700);
  text(ctx,'ANUGERAH BINTANG POPULAR',margin,127,45,'#e5c479',750);
  text(ctx,'LAPORAN RASMI KEPUTUSAN UNDIAN',margin,182,24,'#ffffff',600);
  text(ctx,'Program',margin,310,20,'#65736b',600);
  ctx.font='650 32px '+fontFamily;ctx.fillStyle='#17201c';
  let y=writeWrapped(ctx,report.title,margin,354,W-margin*2,40)+15;
  text(ctx,'Kategori',margin,y,20,'#65736b',600);
  ctx.font='750 37px '+fontFamily;ctx.fillStyle='#17201c';
  y=writeWrapped(ctx,c.name,margin,y+48,W-margin*2,46)+10;
  text(ctx,c.voted+' / '+c.eligible+' pengundi  ·  100% selesai',margin,y+25,29,'#286644',700);
  text(ctx,'Dijana: '+dateFormat.format(new Date(report.generatedAt))+' (waktu Malaysia)',margin,y+67,22,'#65736b');
  y+=100;
  box(ctx,margin,y,W-2*margin,3,'#b49145');
  return y+40;
}
function footer(ctx,page){
  box(ctx,margin,H-112,W-2*margin,2,'#b49145');
  text(ctx,'SULIT — UNTUK KEGUNAAN PENYELARAS SAHAJA',margin,H-73,21,'#65736b',650);
  ctx.textAlign='right';text(ctx,'Halaman '+page,W-margin,H-73,21,'#65736b');ctx.textAlign='left';
}
function makeCanvas(){const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;return canvas;}
async function jpeg(canvas){
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Imej laporan tidak dapat dijana.')),'image/jpeg',.72));
  return new Uint8Array(await blob.arrayBuffer());
}
export function buildImagePdf(images,width=W,height=H){
  if(!images.length)throw Error('Tiada halaman laporan.');
  const chunks=[],offsets=[0];let bytes=0;
  const add=part=>{const b=typeof part==='string'?encoder.encode(part):part;chunks.push(b);bytes+=b.byteLength;};
  const obj=(id,parts)=>{offsets[id]=bytes;add(id+' 0 obj\n');for(const part of parts)add(part);add('\nendobj\n');};
  add('%PDF-1.4\n');
  obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2,['<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>']);
  images.forEach((image,i)=>{
    const page=3+i*3,img=page+1,content=page+2;
    obj(page,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>']);
    obj(img,['<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.byteLength+' >>\nstream\n',image,'\nendstream']);
    const stream=encoder.encode('q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n');
    obj(content,['<< /Length '+stream.byteLength+' >>\nstream\n',stream,'endstream']);
  });
  const start=bytes;
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  return new Blob(chunks,{type:'application/pdf'});
}
export async function downloadAwardPdf(report,isCurrent=()=>true,onProgress=()=>{}){
  if(!report?.categories?.length||report.categories.some(c=>!c.complete||c.voted!==c.eligible||!c.eligible||!Array.isArray(c.results)||!c.results.length))
    throw Error('Keputusan belum lengkap.');
  if(!isCurrent())return;
  await loadReportFont(report);
  const pages=[];
  let pageNumber=0;
  for(const c of report.categories){
    const leaders=c.results.filter(r=>r.rank===1);
    if(!leaders.length)throw Error('Rekod keputusan tidak lengkap.');
    let cursor=0;
    do{
      if(!isCurrent())return;
      const canvas=makeCanvas(),ctx=canvas.getContext('2d');
      if(!ctx)throw Error('Peranti tidak menyokong penjanaan PDF.');
      let y;
      pageNumber++;
      if(cursor===0)y=pageHeader(ctx,report,c,pageNumber);
      else{
        box(ctx,0,0,W,H,'#fff');box(ctx,0,0,W,105,'#17201c');
        text(ctx,'ANUGERAH BINTANG POPULAR — SULIT',margin,65,32,'#e5c479',700);
        ctx.font='700 30px '+fontFamily;ctx.fillStyle='#17201c';
        y=writeWrapped(ctx,c.name,margin,150,W-margin*2,38)+16;
      }
      // Display all tied winners in the ranking; the heading must never imply a sole winner.
      if(cursor===0){
        text(ctx,leaders.length===1?'JUARA KATEGORI':'KEPUTUSAN SERI — '+leaders.length+' CALON',margin,y+24,23,'#9b7937',750);
        ctx.font='700 36px '+fontFamily;ctx.fillStyle='#17201c';
        y=writeWrapped(ctx,leaders.length===1?leaders[0].name:'Semua calon kedudukan pertama berkongsi jumlah undian tertinggi.',margin,y+74,W-margin*2,42);
        text(ctx,leaders[0].votes+' undian tertinggi',margin,y+8,24,'#286644',650);
        y+=55;
      }
      box(ctx,margin,y,W-margin*2,56,'#17201c');
      text(ctx,'KED.',margin+15,y+37,22,'#ffffff',700);
      text(ctx,'NAMA CALON / GRAF UNDIAN',margin+115,y+37,22,'#ffffff',700);
      ctx.textAlign='right';text(ctx,'UNDI (%)',W-margin-15,y+37,22,'#ffffff',700);ctx.textAlign='left';
      y+=56;
      const begin=cursor;
      while(cursor<c.results.length){
        const r=c.results[cursor];
        ctx.font='550 27px '+fontFamily;
        // Measure wrapped lines on a separate pass without drawing.
        const nameWidth=690, words=String(r.name).split(/\s+/u);
        let lines=1,line='';
        for(const word of words){
          const next=line?line+' '+word:word;
          if(ctx.measureText(next).width<=nameWidth){line=next;continue;}
          if(line)lines++;
          line='';
          for(const char of word){
            if(line&&ctx.measureText(line+char).width>nameWidth){lines++;line=char;}else line+=char;
          }
        }
        const rowHeight=Math.max(82,lines*34+44);
        if(y+rowHeight>H-142&&cursor>begin)break;
        if(y+rowHeight>H-142)throw Error('Kandungan laporan melebihi ruang halaman.');
        box(ctx,margin,y,W-margin*2,rowHeight,cursor%2===0?'#f2f5f1':'#fff');
        text(ctx,r.rank,margin+17,y+37,27,'#17201c',700);
        ctx.font='550 27px '+fontFamily;ctx.fillStyle='#17201c';
        writeWrapped(ctx,r.name,margin+115,y+35,nameWidth,34);
        ctx.textAlign='right';text(ctx,r.votes+' ('+(r.votes/c.voted*100).toFixed(1)+'%)',W-margin-15,y+37,24,'#17201c',700);ctx.textAlign='left';
        box(ctx,margin+115,y+rowHeight-27,nameWidth,12,'#dfe6df');
        box(ctx,margin+115,y+rowHeight-27,nameWidth*r.votes/c.voted,12,r.rank===1?'#b49145':'#438363');
        cursor++;y+=rowHeight;
      }
      footer(ctx,pageNumber);
      pages.push(await jpeg(canvas));
      canvas.width=canvas.height=1;
      onProgress(pages.length);
      await new Promise(resolve=>setTimeout(resolve,0));
    }while(cursor<c.results.length);
  }
  if(!isCurrent())return;
  const blob=buildImagePdf(pages);
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=report.categories.length===1?'anugerah-bintang-popular-kategori.pdf':'anugerah-bintang-popular-keseluruhan.pdf';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
