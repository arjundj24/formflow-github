/* ============================================================
   Off-site backup — offline tests.
   Uses a fake rclone (see the note in the README) so every failure
   path can be exercised without a real Google account.
   Run: node offsite-tests.js
   ============================================================ */
const fs=require('fs'),path=require('path');
const B=require('./backup.js');
const OFF=require('./offsite.js');
const DATA=require('os').tmpdir()+'/ff-offsite-test';
fs.rmSync(DATA,{recursive:true,force:true});fs.mkdirSync(DATA+"/backups",{recursive:true});
/* A test that depends on the machine's leftover state is not a test. The fake
   remote lives in /tmp and must start empty every run. */
fs.rmSync('/tmp/remote-state',{recursive:true,force:true});
const dataFile=DATA+'/db.json';
const db={events:[{id:'E1'}],regs:[{regId:'R1'},{regId:'R2'}],users:[{id:'U1'}],sessions:[],activity:[]};
fs.writeFileSync(dataFile,JSON.stringify(db));
const backups=B.createBackups({dataFile});
backups.attach(()=>db);
let pass=0,fail=0;
const ok=(n,c,d)=>{c?(pass++,console.log('  ✓',n,d?' ⟨'+d+'⟩':'')):(fail++,console.log('  ✗',n,d?' ⟨'+d+'⟩':''));};

/* 1. not configured at all */
delete process.env.FF_OFFSITE_REMOTE;
let m=OFF.createOffsite({backups,dataFile,getDb:()=>db});
let st=m.status();
ok('inert with no destination', st.configured===false, 'problem: '+st.problem.slice(0,40));
ok('status explains why', /FF_OFFSITE_REMOTE/.test(st.problem));
m.backupNow('x',out=>{
  ok('backupNow refuses cleanly instead of throwing', out.ok===false && out.skipped===true);

  /* 2. configured + working */
  process.env.FF_OFFSITE_REMOTE='gdrive:formflow-backups';
  process.env.FF_RCLONE=process.env.FF_FAKE_RCLONE || '/tmp/fakerclone/rclone';
  m=OFF.createOffsite({backups,dataFile,getDb:()=>db});
  ok('configured once a remote exists', m.status().configured===true, 'rclone '+m.status().rclone);
  m.backupNow('manual',out=>{
    ok('upload succeeds', out.ok===true, out.file);
    const st2=m.status();
    ok('status records the success', !!st2.lastOkAt && st2.lastError===null);
    ok('records the size', st2.lastBytes>0, st2.lastBytes+' bytes');
    ok('not stale right after a backup', st2.stale===false);

    /* 3. verify: good copy */
    m.verify(v=>{
      ok('verify downloads and parses the copy', v.ok===true, v.ok?('remote: '+JSON.stringify(v.remote)):v.error);
      ok('verify compares against live counts', v.ok && v.remote.registrations===2 && v.remote.users===1);

      /* 4. rclone fails mid-upload */
      fs.writeFileSync('/tmp/remote-state/fail','');
      m.backupNow('manual',bad=>{
        ok('a failed upload is reported, not swallowed', bad.ok===false, bad.error.slice(0,50));
        ok('failure is kept in status', /permission denied/.test(m.status().lastError||''));
        ok('a failure does NOT clear the last good time', !!m.status().lastOkAt);
        fs.unlinkSync('/tmp/remote-state/fail');

        /* 5. remote is empty */
        fs.writeFileSync('/tmp/remote-state/empty','');
        m.verify(v2=>{
          ok('an empty remote is caught', v2.ok===false && /empty/i.test(v2.error), v2.error);
          fs.unlinkSync('/tmp/remote-state/empty');

          /* 6. remote copy is valid JSON but has no data */
          /* the remote now holds a valid-looking but EMPTY database */
          fs.rmSync('/tmp/remote-state',{recursive:true,force:true});fs.mkdirSync('/tmp/remote-state',{recursive:true});
          fs.writeFileSync('/tmp/remote-state/auto-empty.json','{"events":[],"regs":[],"users":[]}');
          m.verify(v3=>{
            ok('a copy with 0 registrations is caught, not trusted', v3.ok===false, v3.error);
            fs.rmSync('/tmp/remote-state',{recursive:true,force:true});
            console.log(`\n  ${pass} passed, ${fail} failed`);
            process.exit(fail?1:0);
          });
        });
      });
    });
  });
});
