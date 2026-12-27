import { config } from './database';
const s = config();
console.log('Local demo only');
console.table([
  { login: s.DEMO_OWNER_LOGIN, password: s.DEMO_OWNER_PASS },
  { login: s.DEMO_RECEPTION_LOGIN, password: s.DEMO_RECEPTION_PASS },
]);
