/* Clear demo data. Restart the server afterwards. */
const fs = require('fs'), path = require('path');
const f = path.join(__dirname, 'data', 'db.json');
try { fs.unlinkSync(f); console.log('demo data cleared — restart the server'); }
catch (e) { console.log('already clean'); }
