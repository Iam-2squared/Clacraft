// Optional, time-limited read-only world image. Compiled into the server only.
// Never accept a device's save, identity or world ID as a source of truth.
const images=typeof __CLACRAFT_VISITS__==='undefined'?null:__CLACRAFT_VISITS__
export function visitFor(code,now=Date.now(),data=images){
  if(!data||!Number.isSafeInteger(data.until)||now>=data.until)return null
  return data.worlds[code]??null
}
export const visitUntil=()=>images?.until>Date.now()?images.until:0
export const quotaError=e=>/exceeded allowed rows|durable objects free tier|daily (?:limit|quota)/i.test(String(e))
