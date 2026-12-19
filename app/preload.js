const {ipcRenderer,webUtils}=require('electron');
let cb=null;
ipcRenderer.on('nx-progress',(e,p)=>{if(cb)cb(p)});
window.nativeExport={
  getPath:f=>{try{return webUtils.getPathForFile(f)}catch(e){return ''}},
  saveTemp:(name,buf)=>ipcRenderer.invoke('nx-tmp',name,buf),
  probe:paths=>ipcRenderer.invoke('nx-probe',paths),
  info:()=>ipcRenderer.invoke('nx-info'),
  run:job=>ipcRenderer.invoke('nx-run',job),
  cancel:()=>ipcRenderer.send('nx-cancel'),
  onProgress:f=>{cb=f},
  saveProject:(t,cur)=>ipcRenderer.invoke('nx-save-project',t,cur),
  openProject:()=>ipcRenderer.invoke('nx-open-project'),
  saveMedia:(n,b)=>ipcRenderer.invoke('nx-save-media',n,b),
  reveal:p=>ipcRenderer.send('nx-reveal',p)
};
