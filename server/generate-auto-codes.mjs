import { randomBytes, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const plans = [['15 минут',900], ['1 час',3600], ['3 часа',10800], ['12 часов',43200],
  ['Сутки',86400], ['3 суток',259200], ['Неделя',604800], ['30 суток',2592000]];
const entries = plans.map(([label, seconds]) => {
  const code = randomBytes(12).toString('hex').toUpperCase();
  return { label, seconds, code, digest: createHash('sha256').update(code).digest('hex') };
});
writeFileSync('../ostrov-private-test-codes.txt', entries.map(({label,code}) => label + ' — ' + code).join('\n'), {flag:'wx'});
writeFileSync('../ostrov-test-codes-import.sql', 'insert into public.ostrov_auto_codes(digest,seconds) values\n' +
  entries.map(({digest,seconds}) => "  ('" + digest + "', " + seconds + ')').join(',\n') + '\non conflict do nothing;\n', {flag:'wx'});
