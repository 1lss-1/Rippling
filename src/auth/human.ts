import type { CloudflareEnv } from "./index";

export async function verifiedRegistration(env:CloudflareEnv, hostname:string, token:unknown) {
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY ||
      typeof token!=="string" || !token || token.length>2048) return false;
  try {
    const response=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method:"POST", signal:AbortSignal.timeout(8000),
      body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token})
    });
    if (!response.ok) return false;
    const result=await response.json<{success:boolean;hostname:string;action:string}>();
    return result.success===true && result.hostname===hostname && result.action==="register";
  } catch { return false; }
}
