import { execSync } from 'child_process';
import { writeFileSync } from 'fs';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL not found'); process.exit(1); }

const match = url.match(/mysql:\/\/([^:]+):([^@]+)@([^:\/]+):?(\d+)?\/([^?]+)/);
if (!match) { console.error('Cannot parse DATABASE_URL'); process.exit(1); }

const [, user, pass, host, port, db] = match;
const portNum = port || '4000';

console.log(`Exporting database: ${db} from ${host}:${portNum}`);

const outputFile = `/home/ubuntu/ai_tutor_helper_backup_${new Date().toISOString().replace(/[:.]/g, '-').slice(0,19)}.sql`;

try {
  const cmd = `mysqldump --ssl-mode=REQUIRED -h ${host} -P ${portNum} -u "${user}" -p"${pass}" "${db}" --no-tablespaces 2>/dev/null`;
  const result = execSync(cmd, { maxBuffer: 200 * 1024 * 1024 });
  writeFileSync(outputFile, result);
  console.log(`SUCCESS: ${outputFile}`);
  console.log(`File size: ${(result.length / 1024).toFixed(1)} KB`);
} catch (e) {
  console.error('mysqldump failed:', e.message);
  process.exit(1);
}
