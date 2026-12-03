import { cookies } from 'next/headers';
import { z } from 'zod';
import { readConfig } from '@/lib/config';
import { endpoint, json, ok, ApiError } from '@/lib/http';
import { checkPassword, rateLimit, sameOrigin, signToken } from '@/lib/security';

export const POST = endpoint(async request => {
  sameOrigin(request); rateLimit(request,'login',10);
  const { password } = z.object({password:z.string().min(1).max(200)}).parse(await json(request));
  const config = await readConfig();
  if (!config.adminPasswordHash || !config.signingSecret || !checkPassword(password,config.adminPasswordHash)) throw new ApiError(401,'Invalid operator password.','INVALID_CREDENTIALS');
  (await cookies()).set('af_admin',signToken({id:'operator',role:'admin',exp:Date.now()+8*3600000},config.signingSecret),{httpOnly:true,sameSite:'strict',secure:new URL(request.url).protocol==='https:',path:'/',maxAge:8*3600});
  return ok({authenticated:true});
});
export const DELETE = endpoint(async request => { sameOrigin(request); (await cookies()).delete('af_admin'); return ok({authenticated:false}); });
