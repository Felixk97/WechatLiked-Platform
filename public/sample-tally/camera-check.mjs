const $=id=>document.getElementById(id);
const codes={qr:'LC-V79-CAMERA-TEST',linear:'000137'};
const names={qr:'QR code',linear:'Code 128 barcode'};
let scanner=null,epoch=0,stopping=false,state='idle';
const usable=window.isSecureContext&&window.top===window.self&&!!navigator.mediaDevices?.getUserMedia&&!!window.Html5Qrcode;
function display(next,text,placeholder){state=next;$('result').dataset.state=next;$('result').textContent=text;$('cam').dataset.state=next;$('cam').dataset.message=placeholder;}
function controls(){ $('start').disabled=!usable||!!scanner||stopping;$('stop').disabled=!scanner;$('kind').disabled=!!scanner||stopping;$('start').textContent=state==='pass'?'Scan again':'Start camera'; }
async function release(active){try{await active?.stop()}catch{}try{active?.clear()}catch{}active?.deviceCheckHost?.remove();}
async function stop(message){const token=++epoch,active=scanner;scanner=null;stopping=true;controls();await release(active);if(token===epoch){stopping=false;controls();$('status').textContent=message;}}
$('kind').onchange=()=>{if(scanner||stopping)return;display('idle','Ready to scan. No result yet.','Camera preview\nStart camera to begin.');$('status').textContent='Ready. Choose the corresponding fictional test code.';controls();};
$('start').onclick=async()=>{
 if(!usable||scanner||stopping||document.hidden)return;
 const token=++epoch,kind=$('kind').value,expected=codes[kind];let active;
 display('scanning','Waiting for '+names[kind]+'…','Starting camera…');$('status').textContent='Allow camera access and point at the selected fictional code.';
 try{
  const host=document.createElement('div');host.id='camera-session-'+token;$('cam').replaceChildren(host);
  active=new window.Html5Qrcode(host.id,{verbose:false,experimentalFeatures:{useBarCodeDetectorIfSupported:false}});active.deviceCheckHost=host;scanner=active;controls();
  await active.start({facingMode:{ideal:'environment'}},{fps:12,qrbox:(w,h)=>({width:Math.max(50,Math.floor(w*.85)),height:Math.max(50,Math.floor(Math.min(h*.6,220)))})},value=>{
   if(token!==epoch||scanner!==active||document.hidden)return;
   if(value!==expected){$('status').textContent='A different code was detected. Use the selected fictional test code.';return;}
   display('pass',`✓ ${names[kind]} detected successfully\n${expected}\nPASS — exact fictional code verified.`,`✓ Scan successful\n${expected}\nCamera off after verification.`);
   $('status').textContent='Code detected. Stopping camera…';void stop('Scan successful. Camera stopped automatically. Tap Scan again to repeat.');
  },()=>{});
  if(token!==epoch||scanner!==active){await release(active);return;}
  $('status').textContent='Camera active. Point at the fictional code.';
 }catch(e){if(token===epoch){display('fail','FAIL — camera could not start.','Camera unavailable\nCheck permissions and retry.');await stop('Check browser permission, HTTPS or localhost, and camera availability.');}else await release(active);}
};
$('stop').onclick=()=>{display('idle','Stopped — no verified result.','Camera stopped\nStart camera to retry.');void stop('Camera stopped.');};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&scanner){display('idle','Stopped — page hidden.','Camera stopped\nStart camera to retry.');void stop('Camera stopped.');}});
window.addEventListener('pagehide',()=>{if(scanner)void stop('Camera stopped.');});
display('idle','Ready to scan. No result yet.','Camera preview\nStart camera to begin.');$('status').textContent=usable?'Ready. Choose a fictional test code.':'Camera requires a supported browser on HTTPS or localhost. Open this page directly.';controls();
