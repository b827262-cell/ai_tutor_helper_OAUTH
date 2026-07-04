import { spawn } from 'child_process';
import { createWriteStream } from 'fs';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL not found'); process.exit(1); }

const match = url.match(/mysql:\/\/([^:]+):([^@]+)@([^:\/]+):?(\d+)?\/([^?]+)/);
if (!match) { console.error('Cannot parse DATABASE_URL'); process.exit(1); }

const [, user, pass, host, port, db] = match;
const portNum = port || '4000';

const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outputFile = `/home/ubuntu/ai_tutor_helper_backup_${timestamp}.sql`;

console.log(`Exporting database: ${db} from ${host}:${portNum}`);
console.log(`Output: ${outputFile}`);

const outStream = createWriteStream(outputFile);

const child = spawn('mysqldump', [
  '--ssl-mode=REQUIRED',
  '-h', host,
  '-P', portNum,
  `-u${user}`,
  `-p${pass}`,
  '--no-tablespaces',
  db
], { stdio: ['ignore', 'pipe', 'pipe'] });

child.stdout.pipe(outStream);

child.stderr.on('data', (d) => {
  const msg = d.toString();
  if (!msg.includes('Warning')) console.error('STDERR:', msg);
});

child.on('close', (code) => {
  outStream.end();
  if (code === 0) {
    import('fs').then(fs => {
      const size = fs.statSync(outputFile).size;
      console.log(`SUCCESS! File size: ${(size / 1024).toFixed(1)} KB`);
      console.log(`File: ${outputFile}`);
    });
  } else {
    console.error(`mysqldump exited with code ${code}`);
    process.exit(1);
  }
});
