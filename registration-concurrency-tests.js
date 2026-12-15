'use strict';
// Runs against a fresh local process and disposable data, never a real server.
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer(); s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-reg-test-'));
  const port = await freePort();
  const later = new Date(Date.now() + 86400000 * 20).toISOString();
  const event = {
    id: 'TEST', slug: 'test', publicSlug: 'test-form', title: 'Test event', status: 'published',
    acceptingResponses: true, workspaceId: 'TESTWS', startsAt: later, deadline: later,
    capacity: 1, waitlistEnabled: true, waitlistCap: 1, schemaVersion: 1,
    secret: 'a'.repeat(64), fields: [
      {key:'name', label:'Name', type:'text', required:true},
      {key:'email', label:'Email', type:'email', required:true},
      {key:'phone', label:'Phone', type:'phone', required:true}
    ]
  };
  fs.writeFileSync(path.join(dir,'db.json'), JSON.stringify({users:[],sessions:[],workspaces:[],events:[event],regs:[],seq:1,migratedV3:true}));
  const env = {...process.env,PORT:String(port),FF_DATA_DIR:dir,FF_SEED_DEMO:'0',FF_STORAGE_BACKEND:'local',FF_LIMITS:'off'};
  const server = spawn(process.execPath,[path.join(__dirname,'server.js')],{env});
  let output=''; server.stdout.on('data',x=>output+=x);server.stderr.on('data',x=>output+=x);
  try {
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('server did not start: '+output)),10000);
      server.stdout.on('data',x=>{if(String(x).includes('FormFlow running on')){clearTimeout(timer);resolve();}});
      server.on('exit',code=>{clearTimeout(timer);reject(new Error('server stopped: '+code+' '+output));});
    });
    const submit=async (email,phone)=>{
      const r=await fetch(`http://127.0.0.1:${port}/api/f/test-form`,{
        method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({answers:{name:'Test Person',email,phone}})
      });return {status:r.status,body:await r.json()};
    };
    const attempts=await Promise.all(Array.from({length:10},()=>submit('same@example.org','9876543210')));
    assert.strictEqual(attempts.filter(r=>r.status===201).length,1,JSON.stringify(attempts));
    assert.strictEqual(attempts.filter(r=>r.status===409 && r.body.code==='already-registered').length,9,JSON.stringify(attempts));
    console.log('PASS: concurrent duplicate submissions produce one registration');
    const waiting=await submit('second@example.org','9876543211');
    assert.strictEqual(waiting.status,202,JSON.stringify(waiting));
    const overflow=await submit('third@example.org','9876543212');
    assert.strictEqual(overflow.status,409,JSON.stringify(overflow));
    console.log('PASS: waitlist capacity is enforced');
  } finally {
    await new Promise(resolve=>{server.once('exit',resolve);server.kill();setTimeout(resolve,2000);});
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
