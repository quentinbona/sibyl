import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/cesium',{recursive:true});
for (const dir of ['Assets','Workers','ThirdParty','Widgets']) {
  cpSync('node_modules/cesium/Build/Cesium/'+dir,'public/cesium/'+dir,{recursive:true});
}
