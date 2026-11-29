import {readdir,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
async function walk(path) {
  for (const entry of await readdir(path,{withFileTypes:true})) {
    if (['node_modules','.git'].includes(entry.name)) continue;
    const name=path+'/'+entry.name;
    if(entry.isDirectory()) await walk(name);
    else if(/\.(mjs|ts)$/.test(name)) {
      const source=await readFile(name,'utf8');
      if(/^\s*debugger\s*;?/m.test(source)) throw Error('Debugger statement: '+name);
      const result=spawnSync(process.execPath,['--check',name],{encoding:'utf8'});
      if(result.status!==0) throw Error(name+' '+result.stderr);
    }
  }
}
await walk('.');console.log('Syntax and debugger checks passed');
