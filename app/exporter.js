'use strict';
/* ClipKori native exporter: runs FFmpeg (GPU encoder when available) on a job built by the editor UI. */
const {spawn}=require('child_process');
const fs=require('fs'),path=require('path'),os=require('os');

function ffmpegPath(){
  if(process.env.CLIPKORI_FFMPEG)return process.env.CLIPKORI_FFMPEG;
  const res=process.resourcesPath;
  if(res){const p=path.join(res,'ffmpeg',process.platform==='win32'?'ffmpeg.exe':'ffmpeg');if(fs.existsSync(p))return p}
  return 'ffmpeg';
}
function exec(bin,args){
  return new Promise(res=>{
    let out='',err='';
    let p;try{p=spawn(bin,args,{windowsHide:true})}catch(e){return res({code:-1,out,err:String(e)})}
    p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>{err+=d;if(err.length>200000)err=err.slice(-100000)});
    p.on('error',e=>res({code:-1,out,err:String(e)}));p.on('close',c=>res({code:c,out,err}));
  });
}
async function pool(items,n,fn){
  let i=0;const out=new Array(items.length);
  await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length){const k=i++;out[k]=await fn(items[k],k)}}));
  return out;
}

/* ---- file probing (stream presence) ---- */
async function probe(bin,paths){
  const out={};
  await pool(paths,6,async p=>{
    const r=await exec(bin,['-hide_banner','-i',p]);
    const lines=r.err.split(/\r?\n/).filter(l=>/Stream #/.test(l));
    out[p]={ok:/Duration:/.test(r.err),
      video:lines.some(l=>/Video:/.test(l)&&!/attached pic/.test(l)),
      audio:lines.some(l=>/Audio:/.test(l))};
  });
  return out;
}

/* ---- encoder detection ---- */
const ENC={
  nvenc:{label:'NVIDIA NVENC (GPU)',pix:'yuv420p',args:o=>['-c:v','h264_nvenc','-preset','p4','-tune','hq','-rc','vbr','-cq','23','-b:v',o.br,'-maxrate',o.maxr,'-bufsize',o.buf,'-g',o.g]},
  qsv:{label:'Intel QuickSync (GPU)',pix:'nv12',args:o=>['-c:v','h264_qsv','-preset','veryfast','-b:v',o.br,'-maxrate',o.maxr,'-g',o.g]},
  amf:{label:'AMD AMF (GPU)',pix:'yuv420p',args:o=>['-c:v','h264_amf','-quality','speed','-rc','vbr_peak','-b:v',o.br,'-maxrate',o.maxr,'-g',o.g]},
  x264:{label:'x264 (CPU)',pix:'yuv420p',args:o=>['-c:v','libx264','-preset','veryfast','-crf','20','-g',o.g]},
};
let encCache=null;
function encOpts(bitrate,fps){const b=Math.round(bitrate/1e6);return{br:b+'M',maxr:Math.round(b*1.5)+'M',buf:b*2+'M',g:String(Math.round(fps*2))}}
async function detectEncoder(bin,force){
  if(encCache&&!force)return encCache;
  if(process.env.CLIPKORI_ENCODER&&ENC[process.env.CLIPKORI_ENCODER])return encCache={name:process.env.CLIPKORI_ENCODER,...ENC[process.env.CLIPKORI_ENCODER]};
  for(const name of['nvenc','qsv','amf','x264']){
    const e=ENC[name];
    const r=await exec(bin,['-hide_banner','-y','-nostdin','-f','lavfi','-i','color=c=black:s=1280x720:r=30:d=0.5','-frames:v','10',...e.args(encOpts(8e6,30)),'-pix_fmt',e.pix,'-f','null','-']);
    if(r.code===0)return encCache={name,...e};
  }
  return encCache={name:'x264',...ENC.x264};
}
let styleCache=null;
async function filterStyle(bin,tmp){
  if(styleCache)return styleCache;
  fs.mkdirSync(tmp,{recursive:true});
  const f=path.join(tmp,'probe-filter.txt');fs.writeFileSync(f,'[0:v]null[o]');
  for(const [name,flag] of[['slash','-/filter_complex'],['script','-filter_complex_script']]){
    const r=await exec(bin,['-hide_banner','-y','-nostdin','-f','lavfi','-i','color=c=black:s=64x64:d=0.1',flag,f,'-map','[o]','-frames:v','1','-f','null','-']);
    if(r.code===0)return styleCache=name;
  }
  throw new Error('This FFmpeg build accepts neither -/filter_complex nor -filter_complex_script.');
}
async function info(){
  const bin=ffmpegPath();const r=await exec(bin,['-version']);
  if(r.code!==0)return{ok:false,bin};
  const e=await detectEncoder(bin);
  return{ok:true,bin,encoder:e.name,label:e.label,version:(r.out.split('\n')[0]||'')};
}

/* ---- run a job ---- */
const concatLine=p=>`file '${p.replace(/\\/g,'/').replace(/'/g,"'\\''")}'`;

async function run(job,{onProgress,tmpDir,outPath,children}){
  const bin=ffmpegPath();
  const enc=await detectEncoder(bin);
  const t0=Date.now();
  fs.mkdirSync(tmpDir,{recursive:true});
  const style=await filterStyle(bin,tmpDir);
  const fc=f=>style==='slash'?['-/filter_complex',f]:['-filter_complex_script',f];
  const ver=((await exec(bin,['-version'])).out.split('\n')[0]||'').slice(0,80);
  let cancelled=false;
  const kids=children||new Set();
  const cancel=()=>{cancelled=true;for(const k of kids)try{k.kill()}catch(e){}};
  const frameDone=new Map();let totalFrames=job.frames,lastReport=0;
  const report=force=>{
    const now=Date.now();if(!force&&now-lastReport<250)return;lastReport=now;
    let done=0;for(const v of frameDone.values())done+=v;
    const el=(now-t0)/1000,sp=job.kind==='mp4'?(done/job.fps)/Math.max(.01,el):0;
    onProgress&&onProgress({done,total:totalFrames,speed:sp,eta:sp>0?(totalFrames-done)/job.fps/sp:0,encoder:enc.label,stage:'render'});
  };
  const ffrun=(args,key,hw)=>new Promise(res=>{
    if(cancelled)return res({code:-2,err:'cancelled'});
    const p=spawn(bin,args,{windowsHide:true});kids.add(p);
    let err='',buf='';
    p.stdout.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+1);const m=/^frame=(\d+)/.exec(l);if(m&&key){frameDone.set(key,+m[1]);report()}}});
    p.stderr.on('data',d=>{err+=d;if(err.length>20000)err=err.slice(-10000)});
    p.on('error',e=>{kids.delete(p);res({code:-1,err:String(e)})});
    p.on('close',c=>{kids.delete(p);res({code:cancelled?-2:c,err})});
  });
  const base=['-hide_banner','-y','-nostdin','-loglevel','error'];
  const inArgs=(inputs,hw)=>inputs.flatMap(i=>[...(hw&&i.dec?['-hwaccel','auto']:[]),...i.pre,'-i',i.path]);
  const pad=n=>String(n).padStart(5,'0');
  let usedLabel=enc.label;const vlist=[],alist=[];
  const tasks=[];
  const wantV=job.kind==='mp4';
  for(const c of job.chunks){
    const k=pad(c.i);
    if(wantV){
      const vf=path.join(tmpDir,`v${k}.txt`),vo=path.join(tmpDir,`v${k}.mkv`);
      fs.writeFileSync(vf,c.v.script);vlist.push(vo);
      tasks.push(async()=>{
        const mk=(hw,en)=>[...base,'-progress','pipe:1','-nostats',...inArgs(c.v.inputs,hw),...fc(vf),'-map','[vout]','-frames:v',String(c.n),'-an',
          ...en.args(encOpts(job.bitrate,job.fps)),'-pix_fmt',en.pix,'-r',String(job.fps),'-fps_mode','cfr',vo];
        const tries=[[true,enc],[false,enc]];if(enc.name!=='x264')tries.push([false,{name:'x264',...ENC.x264}]);
        let r,log='';
        for(const [hw,en] of tries){
          let wait=0;
          do{
            frameDone.set(k,0);r=await ffrun(mk(hw,en),k,hw);
            /* GPU busy (too many parallel encode sessions): wait and retry the same encoder */
            if(r.code>0&&en.name!=='x264'&&/OpenEncodeSessionEx|no capable devices|encode session|out of memory|resource busy/i.test(r.err)&&wait<8&&!cancelled){wait++;await new Promise(z=>setTimeout(z,1500*wait));continue}
            break;
          }while(true);
          if(r.code===0||cancelled){if(r.code===0&&en.name!==enc.name)usedLabel=en.label+' (GPU encoder failed, used CPU)';break}
          log+=`[${en.name}${hw?'+hwdec':''}] ${r.err.slice(-600)}\n`;
        }
        if(r.code!==0&&!cancelled)throw new Error(`Video chunk ${c.i} failed.\n${ver}\nEncoder tried: ${tries.map(t=>t[1].name).join(' > ')}\n\n${log}`);
        frameDone.set(k,c.n);report(true);
      });
    }
    const af=path.join(tmpDir,`a${k}.txt`),ao=path.join(tmpDir,`a${k}.flac`);
    fs.writeFileSync(af,c.a.script);alist.push(ao);
    tasks.push(async()=>{
      const args=[...base,...inArgs(c.a.inputs,false),...fc(af),'-map','[aout]','-c:a','flac','-compression_level','0','-ar','48000','-ac','2','-sample_fmt','s32',ao];
      const r=await ffrun(args,null,false);
      if(r.code!==0&&!cancelled)throw new Error('Audio chunk '+c.i+' failed.\n'+ver+'\n'+r.err.slice(-1500));
      if(!wantV){frameDone.set('a'+k,c.n);report(true)}
    });
  }
  if(!wantV)totalFrames=job.chunks.reduce((s,c)=>s+c.n,0);
  const cores=os.cpus().length,conc=wantV?(enc.name==='x264'?2:Math.max(1,Math.min(8,job.parallel||3))):Math.min(4,Math.max(1,cores-1));
  let failed=null;
  await pool(tasks,conc,async t=>{if(failed||cancelled)return;try{await t()}catch(e){failed=e;cancel()}});
  if(failed&&!(cancelled&&failed.message==='cancelled'))throw failed;
  if(cancelled)return{canceled:true};
  /* final mux */
  onProgress&&onProgress({done:totalFrames,total:totalFrames,speed:0,eta:0,encoder:enc.label,stage:'mux'});
  const lv=path.join(tmpDir,'v.txt'),la=path.join(tmpDir,'a.txt');
  fs.writeFileSync(lv,vlist.map(concatLine).join('\n'));fs.writeFileSync(la,alist.map(concatLine).join('\n'));
  let args;
  if(job.kind==='mp4')args=[...base,'-f','concat','-safe','0','-i',lv,'-f','concat','-safe','0','-i',la,'-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',outPath];
  else if(job.kind==='wav')args=[...base,'-f','concat','-safe','0','-i',la,'-c:a','pcm_s16le',outPath];
  else args=[...base,'-f','concat','-safe','0','-i',la,'-c:a','aac','-b:a','192k','-movflags','+faststart',outPath];
  const r=await ffrun(args,null,false);
  if(cancelled)return{canceled:true};
  if(r.code!==0)throw new Error('Final mux failed:\n'+r.err.slice(-1500));
  return{ok:true,path:outPath,seconds:(Date.now()-t0)/1000,encoder:usedLabel,warnings:job.warnings||[]};
}

module.exports={ffmpegPath,probe,detectEncoder,info,run};
