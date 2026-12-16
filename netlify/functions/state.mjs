import { getStore } from '@netlify/blobs';
import { makeHandler } from '../../lib/state.mjs';

export const config = {path:['/api/state','/api/login','/api/logout']};
export default async function(req) {
  // Un almacén de sitio, no asociado a cada despliegue.
  return makeHandler({
    password:process.env.RUMBO_PASSWORD,
    getStore:()=>getStore({name:'rumbo-peru-shared',consistency:'strong'})
  })(req);
}
