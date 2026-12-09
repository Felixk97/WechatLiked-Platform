// Retry transient download failures only; worker termination also cancels the delay.
export async function prepareWithRetry(prepare,progress=()=>{},wait=ms=>new Promise(r=>setTimeout(r,ms))){
 for(let attempt=0;;attempt++){
  try{return await prepare()}
  catch(e){const m=String(e?.message||e);if(attempt>=2||!/failed to fetch|network error|network request|internet disconnected|connection reset|timed out|HTTP (429|502|503|504)/i.test(m))throw e;
   progress(`Model connection interrupted. Retrying ${attempt+1} of 2…`);await wait(1500*(attempt+1));}
 }
}
