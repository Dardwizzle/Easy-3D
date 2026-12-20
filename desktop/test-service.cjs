const {fork}=require('child_process');
const c=fork('./desktop-build/server.mjs',[],{env:{...process.env,NODE_ENV:'production',EASY3D_DESKTOP:'1',EASY3D_WEB_ROOT:process.cwd()},silent:true});
c.stderr.on('data',x=>process.stderr.write(x));
const timer=setTimeout(()=>{c.kill();process.exitCode=1},12000);
c.on('message',async m=>{try{const r=await fetch('http://127.0.0.1:'+m.port);console.log('Bundled service HTTP',r.status,'HTML', (await r.text()).includes('<html'));const d=await fetch('http://127.0.0.1:'+m.port+'/docs/');console.log('Service started on the stable desktop loopback port')}catch(e){console.error(e);process.exitCode=1}finally{clearTimeout(timer);c.kill()}});
c.on('exit',code=>{clearTimeout(timer);if(code)process.exitCode=1});
