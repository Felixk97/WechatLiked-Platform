// Local fallback when the optional reviewed html5-qrcode library has not been installed.
// Supports native BarcodeDetector formats where available, and QR via bundled jsQR.
if(!window.Html5Qrcode)window.Html5Qrcode=class {
  constructor(id){this.host=document.getElementById(id);this.running=false;this.token=0;}
  static async getCameras(){return (await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='videoinput').map(x=>({id:x.deviceId,label:x.label}));}
  async start(camera,config,success){
    this.stop();const token=++this.token;
    const video=document.createElement('video');video.autoplay=true;video.playsInline=true;video.muted=true;video.style.width='100%';this.host.replaceChildren(video);
    const constraints=typeof camera==='string'?{deviceId:{exact:camera}}:camera;
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:constraints,audio:false});
      if(token!==this.token)throw Error('Camera stopped');
      this.stream=stream;video.srcObject=stream;await video.play();
      if(token!==this.token)throw Error('Camera stopped');
      this.running=true;
      let detector;try{if(window.BarcodeDetector)detector=new BarcodeDetector()}catch{}
      const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
      const loop=async()=>{if(!this.running||token!==this.token)return;try{if(video.readyState>=2){let found=[];if(detector)try{found=await detector.detect(video)}catch{}if(!found.length&&window.jsQR){const scale=Math.min(1,960/video.videoWidth);c.width=Math.max(1,Math.round(video.videoWidth*scale));c.height=Math.max(1,Math.round(video.videoHeight*scale));ctx.drawImage(video,0,0,c.width,c.height);const img=ctx.getImageData(0,0,c.width,c.height),qr=jsQR(img.data,img.width,img.height);if(qr)found=[{rawValue:qr.data}]}if(this.running&&token===this.token&&found[0]?.rawValue)success(found[0].rawValue)}}catch{}finally{if(this.running&&token===this.token)this.timer=setTimeout(loop,150)}};loop();
    }catch(e){stream?.getTracks().forEach(t=>t.stop());video.srcObject=null;if(token===this.token)await this.stop();throw e;}
  }
  async stop(){this.running=false;++this.token;clearTimeout(this.timer);this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;this.host.replaceChildren();}
  clear(){this.host.replaceChildren();} async applyVideoConstraints(c){await this.stream?.getVideoTracks()[0]?.applyConstraints(c)}
  getRunningTrackCameraCapabilities(){const track=this.stream?.getVideoTracks()[0];return {torchFeature:()=>({isSupported:()=>!!track?.getCapabilities?.().torch,value:()=>!!track?.getSettings?.().torch,apply:v=>track.applyConstraints({advanced:[{torch:v}]})})}}
};
