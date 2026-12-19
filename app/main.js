const {app,BrowserWindow,dialog,session,Menu,ipcMain,shell}=require('electron');
const path=require('path'),fs=require('fs'),os=require('os');
const ex=require('./exporter.js');
app.commandLine.appendSwitch('allow-file-access-from-files');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('enable-features','VaapiVideoEncoder,PlatformHEVCEncoderSupport');
if(!app.requestSingleInstanceLock())app.quit();
let win=null,work=null;
const tmpRoot=path.join(os.tmpdir(),'clipkori-'+process.pid);
const rmTmp=()=>{try{fs.rmSync(tmpRoot,{recursive:true,force:true})}catch(e){}};
ipcMain.handle('nx-info',()=>ex.info());
ipcMain.handle('nx-probe',(e,paths)=>ex.probe(ex.ffmpegPath(),paths));
ipcMain.handle('nx-tmp',(e,name,buf)=>{
  fs.mkdirSync(path.join(tmpRoot,'media'),{recursive:true});
  const p=path.join(tmpRoot,'media',Date.now().toString(36)+Math.random().toString(36).slice(2,6)+'-'+name.replace(/[^\w.\-]/g,'_'));
  fs.writeFileSync(p,Buffer.from(buf));return p;
});

ipcMain.handle('nx-save-project',async(e,text,cur)=>{
  let p=cur;
  if(!p){
    const r=await dialog.showSaveDialog(win,{title:'Save project',defaultPath:'My Project.clipkori',filters:[{name:'ClipKori project',extensions:['clipkori']}]});
    if(r.canceled||!r.filePath)return '';p=r.filePath;
  }
  fs.writeFileSync(p,text,'utf8');return p;
});
ipcMain.handle('nx-open-project',async()=>{
  const r=await dialog.showOpenDialog(win,{title:'Open project',properties:['openFile'],filters:[{name:'ClipKori project',extensions:['clipkori','json']}]});
  if(r.canceled||!r.filePaths[0])return null;
  return {path:r.filePaths[0],text:fs.readFileSync(r.filePaths[0],'utf8')};
});
ipcMain.handle('nx-save-media',(e,name,buf)=>{
  const dir=path.join(app.getPath('userData'),'media');fs.mkdirSync(dir,{recursive:true});
  const p=path.join(dir,Date.now().toString(36)+'-'+name.replace(/[^\w.\-]/g,'_'));
  fs.writeFileSync(p,Buffer.from(buf));return p;
});
ipcMain.on('nx-reveal',(e,p)=>shell.showItemInFolder(p));
ipcMain.on('nx-cancel',()=>{if(work)work.cancel()});
ipcMain.handle('nx-run',async(e,job)=>{
  const ext={mp4:'mp4',wav:'wav',m4a:'m4a'}[job.kind]||'mp4';
  const r=process.env.CLIPKORI_TEST_OUT?{filePath:process.env.CLIPKORI_TEST_OUT}:await dialog.showSaveDialog(win,{title:'Save',defaultPath:path.join(app.getPath('videos'),'clipkori-'+(job.kind==='mp4'?'video':'audio')+'.'+ext),filters:[{name:ext.toUpperCase(),extensions:[ext]}]});
  if(r.canceled||!r.filePath)return{canceled:true};
  const kids=new Set();let cancelled=false;
  work={cancel(){cancelled=true;for(const k of kids)try{k.kill()}catch(e){}}};
  const tmp=path.join(tmpRoot,'job-'+Date.now());
  try{
    const res=await ex.run(job,{tmpDir:tmp,outPath:r.filePath,children:kids,onProgress:p=>{if(win&&!win.isDestroyed())win.webContents.send('nx-progress',p)}});
    return cancelled?{canceled:true}:res;
  }catch(err){return cancelled?{canceled:true}:{error:String(err&&err.message||err)}}
  finally{work=null;try{fs.rmSync(tmp,{recursive:true,force:true})}catch(e){}}
});
app.whenReady().then(()=>{
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((wc,perm,cb)=>cb(['media','audioCapture'].includes(perm)));
  win=new BrowserWindow({width:1440,height:860,minWidth:1000,minHeight:600,backgroundColor:'#14120f',title:'ClipKori',autoHideMenuBar:true,
    webPreferences:{backgroundThrottling:false,contextIsolation:false,preload:path.join(__dirname,'preload.js')}});
  win.maximize();
  win.loadFile(path.join(__dirname,'index.html'));
  win.webContents.on('will-prevent-unload',e=>{
    const r=dialog.showMessageBoxSync(win,{type:'question',buttons:['Quit','Stay'],defaultId:1,cancelId:1,title:'ClipKori',message:'Unsaved work will be lost. Quit anyway?'});
    if(r===0)e.preventDefault();
  });
  win.webContents.session.on('will-download',(e,item)=>{item.setSaveDialogOptions({title:'Save',defaultPath:item.getFilename()})});
});
app.on('window-all-closed',()=>{if(work)work.cancel();rmTmp();app.quit()});
