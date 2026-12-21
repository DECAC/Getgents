// ── La carte que la plume dessine. W : la carte (sans fin) ; M : la feuille vue par la caméra.
uniform float uTb; uniform vec2 uPlume; uniform float uPan, uIncl;
out vec4 O;
const float AY=.40, OM=.80, VF=.050;
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
const float PER=3.4;
vec2 rose(float k){ return vec2(-.86+k*PER,-.30+.22*sin(k*2.1)); }
vec2 navire(float k){ return vec2(.02+k*PER,-.62+.16*sin(k*3.7+1.)); }
float relief(vec2 W,int n){ vec2 g=vec2(vn(W*1.1+31.),vn(W*1.1+77.))-.5; float e=fbm(W*1.35+g*.9+vec2(5.3,2.1),n)-.485;
  float k=floor((W.x+.86)/PER+.5); vec2 a=W-rose(k); e-=.30*exp(-dot(a,a)*22.); k=floor((W.x-.02)/PER+.5); a=W-navire(k); e-=.26*exp(-dot(a,a)*26.); return e; }
vec3 encre(vec3 c,vec3 e,float a){ return mix(c,c*e,clamp(a,0.,1.)); }
float dPlume(vec2 p,out vec2 uv,out float vane){ // p : le long de la plume (y) et en travers (x)
  float u=p.y; const float LG=1.22; float x=p.x-.115*pow(clamp(u/LG,0.,1.2),2.2)*1.0; uv=vec2(x,u);
  float ws=u<.060?mix(.0010,.0135,pow(clamp(u/.060,0.,1.),1.35)):mix(.0125,.0030,smoothstep(.20,LG,u)); float hampe=max(abs(x)-ws,max(-u,u-LG));
  float t=clamp((u-.30)/(LG-.30),0.,1.),b=u-abs(x)*1.25,cote=step(0.,x); float prof=pow(sin(PI*pow(t,.62)),.62); float w=mix(.120,.185,cote)*prof*(1.-.25*t);
  float f=vn(vec2(b*15.+cote*40.,3.)); w*=1.-.20*smoothstep(.62,.80,f)*smoothstep(.02,.2,t); w+=(vn(vec2(b*230.+cote*90.,1.))-.5)*.006*prof+(vn(vec2(b*52.+cote*9.,4.))-.5)*.010*prof;
  vane=max(abs(x)-w,max(.30-u-abs(x)*.9,u-LG-.01)); return min(hampe,vane); }
void main(){
  vec2 q=(gl_FragCoord.xy*2.-uR)/uR.y/uBase; float pq=2./uR.y/uBase,px=pq/uS; vec2 M=q/uS,W=M+vec2(uPan,0.);
  // la feuille
  float n1=fbm(M*1.7+3.,5),n2=fbm(M*9.+8.,4),fib=vn(M*vec2(60.,9.)+n2*3.)*.5+vn(rot(1.1)*M*vec2(80.,12.))*.5;
  vec3 pap=mix(vec3(.83,.73,.55),vec3(.96,.91,.79),smoothstep(.22,.72,n1)); pap*=.955+.07*n2; pap*=mix(1.,.965+.06*fib,vis(px,.006)); pap*=mix(1.,.97+.06*vn(M*340.),vis(px,.003));
  pap=mix(pap,pap*vec3(.80,.64,.44),smoothstep(.70,.86,fbm(M*2.4+40.,4))*.55);
  vec3 c=pap;
  // le front d'avancée : jusqu'où la plume a dessiné, à cette hauteur
  float y=clamp(W.y,-AY,AY),ph=OM*uTb,as=asin(y/AY),d1=mod(ph-as,TAU),d2=mod(ph-(PI-as),TAU),rec=min(d1,d2)/OM,anc=max(d1,d2)/OM;
  float dent=(fbm(vec2(W.y*3.2,7.),3)-.5)*.34*smoothstep(0.,.25,abs(W.y)),Fn=VF*(uTb-rec)+dent,Fa=VF*(uTb-anc)+dent;
  float vu=max(smoothstep(.035,-.015,W.x-Fa),smoothstep(.030,-.010,W.x-Fn)*smoothstep(.0,.30,rec-max(Fn-W.x,0.)*1.1));
  float Fo=VF*(uTb-rec-TAU/OM)+dent,sx=W.x+(n2-.5)*.25,sec=max(smoothstep(-.02,-.30,sx-Fo),smoothstep(-.02,-.30,sx-Fa)*smoothstep(.3,4.,rec));                       // la couleur vient après l'encre
  // tracés préparatoires, au crayon et à l'or
  { float cr=0.; for(int k=0;k<2;k++){ float R1=k==0?.62:1.24; } vec2 g=abs(fract(W/.31+.5)-.5)*.31; cr=max(trait(g.x,.0006,px),trait(g.y,.0006,px))*.16; 
    float k=floor((W.x+.86)/PER+.5); vec2 a=W-rose(k); float an=atan(a.y,a.x),r=length(a); float ry=(abs(fract(an/TAU*32.)-.5)-.5)/32.*TAU*r; float or=trait(ry,.0009,px)*smoothstep(.20,.24,r)*.55;
    c=encre(c,vec3(.55,.50,.48),cr); c=mix(c,vec3(.70,.47,.16),or*.62); }
  if(vu>0.){
    vec3 D=pap; float e=relief(W,6),h=.006,ex=relief(W+vec2(h,0.),4),ey=relief(W+vec2(0.,h),4),e4=relief(W,4); vec2 gr=vec2(ex-e4,ey-e4)/h; float gl=max(length(gr),.25),d=e/gl;        // d : distance signée à la côte
    float lav=fbm(W*5.+60.,4);
    // lavis : mer bleu ardoise qui se perd au large, terres ocre et sauge
    D=mix(D,D*vec3(.46,.66,.77),smoothstep(-.17,.0,e)*step(d,0.)*(.62+.40*lav)*sec); D=mix(D,D*vec3(.76,.88,.93),step(d,0.)*.85*sec);
    D=mix(D,D*vec3(.97,.92,.76),step(0.,d)*sec); D=mix(D,D*vec3(.82,.72,.50),(1.-smoothstep(0.,.055,d))*step(0.,d)*.8*sec); D=mix(D,D*vec3(.78,.87,.66),smoothstep(.45,.65,vn(W*3.1+90.))*step(0.,d)*.6*(.6+.6*lav)*sec);
    vec3 en=vec3(.24,.15,.11);
    // lignes d'eau parallèles à la côte
    if(d<.0){ for(int k=1;k<6;k++){ float f=float(k),o=.0085*f+.0016*f*f; D=encre(D,en*1.5,trait(d+o+(lav-.5)*.004,.0010-.00010*f,px)*(.82-.13*f)); }
      vec2 g=W/vec2(.17,.10); g.x+=.5*mod(floor(g.y),2.); vec3 hh=h3(ivec2(floor(g)),5); vec2 v=(fract(g)-.5-.4*(hh.xy-.5))*vec2(.17,.10); float vg=trait(v.y-.0045*abs(sin(v.x*150.)),.0008,px)*step(abs(v.x),.021+.0*hh.z)*step(.45,hh.z)*step(d,-.075); D=encre(D,en*1.6,vg*.8); }
    // rivières
    { float rv=vn(W*2.3+200.)+.35*vn(W*6.+20.)-.70,rx=vn((W+vec2(h,0.))*2.3+200.)+.35*vn((W+vec2(h,0.))*6.+20.)-.70,ry=vn((W+vec2(0.,h))*2.3+200.)+.35*vn((W+vec2(0.,h))*6.+20.)-.70; float dr=rv/max(length(vec2(rx-rv,ry-rv))/h,.6); float lr=.0034*(1.-smoothstep(.0,.16,e)); float dd=abs(dr)-lr*.8; D=mix(D,D*vec3(.62,.80,.90),sec*plein(dd,px)*step(0.,d)*step(e,.12)); D=encre(D,en*1.3,trait(dd,.0007,px)*step(.002,d)*step(e,.12)*.9); }
    D=encre(D,en,trait(d,.0021+.0012*lav,px)); 
    // forêts, puis montagnes : de haut en bas, les plus proches recouvrent les autres
    if(d>-.02){
      { const float C=.031; vec2 b=floor(W/C); for(int j=1;j>=-1;j--) for(int i=-1;i<=1;i++){ vec2 k=b+vec2(i,j); vec3 hh=h3(ivec2(k),11); vec2 o=(k+.5+(hh.xy-.5)*.7)*C; float ec=relief(o,3); float bois=vn(o*4.2+300.); if(ec<.028||ec>.115||bois<.50) continue; float s=.0125*(.75+.5*hh.z); vec2 g=(W-o)/s; float a=length((g-vec2(0.,.75))*vec2(1.05,.86))-.62-.09*sin(atan(g.y-.75,g.x)*7.+hh.z*9.),pl=px/s; 
          D=mix(D,pap*mix(vec3(1),mix(vec3(.62,.73,.52),vec3(.84,.89,.70),smoothstep(.4,-.5,g.x)),sec),plein(a,pl)); D=encre(D,en*1.1,max(trait(a,.075,pl),trait(g.x,.07,pl)*step(-.05,g.y)*step(g.y,.2))); float ha=trait((abs(fract((g.x+g.y*.5)*2.6)-.5)-.5)/2.6,.045,pl)*step(.05,g.x)*step(a,-.04); D=encre(D,en*1.5,ha*.7*vis(px,.004)); } }
      { const float C=.092; vec2 b=floor(W/C); for(int j=1;j>=-1;j--) for(int i=-1;i<=1;i++){ vec2 k=b+vec2(i,j); vec3 hh=h3(ivec2(k),21); vec2 o=(k+.5+(hh.xy-.5)*.55)*C; float ec=relief(o,3); if(ec<.098) continue; float s=.040*(.75+.45*hh.z)*mix(.8,1.45,smoothstep(.1,.24,ec)); vec2 g=(W-o)/s; g.y+=.45; float pl=px/s;
          float cre=(hh.x-.5)*.3,ax=g.x-cre*g.y; float som=1.22-abs(ax)*1.22-.16*(vn(vec2(g.x*4.+hh.y*30.,2.))-.5)-.10*(vn(vec2(g.x*11.+hh.y*30.,5.))-.5); float a=(g.y-som)*.62; float dans=plein(a,pl)*smoothstep(-.06,.05,g.y); if(dans<=0.&&a>.2) continue;
          vec3 mo=pap*mix(vec3(.97,.94,.86),vec3(.66,.62,.60),smoothstep(-.02,.10,ax+(vn(g*5.+hh.x*9.)-.5)*.35)); mo=mix(mo,vec3(.98,.97,.93),smoothstep(.62,.80,g.y+(vn(g*6.)-.5)*.35)*smoothstep(.14,-.05,ax)); D=mix(D,mo,dans);
          D=encre(D,en*.9,trait(a,.030,pl)*smoothstep(-.02,.08,g.y)); float ar=ax+.10*sin(g.y*9.+hh.y*6.)-.04; D=encre(D,en*1.2,trait(ar,.018,pl)*step(.25,g.y)*step(a,0.)*.8);
          float ha=trait((abs(fract((g.y*.55+ax*1.5)*4.2)-.5)-.5)/6.7,.013+.012*g.y,pl)*smoothstep(.02,.07,ar)*step(a,-.02)*step(.06,g.y)*smoothstep(.62,.35,ar/(max(som,.02)+.2)); D=encre(D,en*1.25,ha*.85*vis(px,.004)); } }
    }
    // rose des vents
    { float k=floor((W.x+.86)/PER+.5); vec2 a=W-rose(k); float r=length(a); if(r<.24){ float an=atan(a.y,a.x); D=mix(D,pap,plein(r-.185,px)*.55); vec3 br=vec3(.62,.40,.13);
        D=mix(D,br*.75,trait(r-.158,.0014,px)); D=mix(D,br*.75,trait(r-.150,.0006,px)); D=encre(D,en,trait((abs(fract(an/TAU*64.)-.5)-.5)/64.*TAU*r,.0008,px)*step(.150,r)*step(r,.158));
        for(int j=2;j>=0;j--){ vec2 p=j==0?a:j==1?rot(PI*.25)*a:rot(PI*.125)*a; if(j==2){ vec2 p2=rot(-PI*.125)*a; if(max(abs(p2.x),abs(p2.y))>max(abs(p.x),abs(p.y))) p=p2; } float l=j==0?.200:j==1?.140:.100,kk=j==0?.026:j==1?.022:.015; vec2 q1=abs(p); float ct=sign(p.x*p.y); if(q1.y>q1.x){ q1=q1.yx; ct=-ct; } vec2 A=vec2(l,0.),B=vec2(kk),nn=normalize(vec2(B.y-A.y,A.x-B.x)); float s=dot(q1-A,nn); vec3 cc=ct>0.?(j==0?vec3(.13,.20,.33):vec3(.45,.27,.10)):vec3(.96,.88,.70); D=mix(D,cc,plein(s,px)); D=encre(D,en*.8,trait(s,.0011,px)); D=encre(D,en*.8,max(trait(q1.y,.0006,px),trait(q1.x-q1.y,.0006,px))*plein(s,px)); }
        D=mix(D,vec3(.75,.50,.17),plein(r-.013,px)); D=encre(D,en*.7,trait(r-.013,.0012,px)); vec2 f=(a-vec2(0.,.212)); float lys=min(length(f*vec2(2.2,1.))-.018,min(length((f-vec2(.011,-.004))*vec2(1.3,1.))-.009,length((f+vec2(.011,.004))*vec2(1.3,1.))-.009)); D=mix(D,vec3(.55,.13,.09),plein(lys,px)); } }
    // un navire
    { float k=floor((W.x-.02)/PER+.5); vec2 a=(W-navire(k))/.085; a=rot(-.05*sin(uTb*.9+k))*a; if(length(a)<1.6){ float pl=px/.085; vec3 oc=vec3(.98,.93,.80);
        float co=max(a.y+.10-.16*a.x*a.x,-(a.y+.42-.32*a.x*a.x)); co=max(co,abs(a.x)-.62+.3*a.y); D=mix(D,vec3(.52,.33,.19),plein(co,pl)); D=encre(D,en*1.2,trait((abs(fract(a.y*14.-a.x*a.x*3.)-.5)-.5)/14.,.008,pl)*plein(co,pl)); D=encre(D,en*.8,trait(co,.020,pl)); D=encre(D,en*.8,max(trait(a.x+.02,.014,pl)*step(-.12,a.y)*step(a.y,1.02),trait(a.x-.38,.011,pl)*step(-.10,a.y)*step(a.y,.72)));
        for(int j=0;j<3;j++){ vec2 o=j==0?vec2(-.02,.28):j==1?vec2(-.02,.70):vec2(.38,.32); vec2 t=j==0?vec2(.30,.19):j==1?vec2(.21,.14):vec2(.19,.15); vec2 v=a-o; v.x-=.10*(1.-v.y*v.y/(t.y*t.y))*step(abs(v.y),t.y); float s=max(abs(v.x)-t.x+.12*(v.y/t.y)*t.x,abs(v.y)-t.y+.03*v.x*v.x/t.x); D=mix(D,oc*(.86+.14*smoothstep(-.3,.2,v.x)),plein(s,pl)); D=encre(D,en*.85,trait(s,.015,pl)); D=encre(D,en*1.5,trait((abs(fract(v.x*11.)-.5)-.5)/11.,.004,pl)*plein(s,pl)*.6); if(j==0) D=mix(D,vec3(.62,.17,.12),plein(min(max(abs(v.x)-.016,abs(v.y)-.09),max(abs(v.y)-.016,abs(v.x)-.09)),pl)); }
        float fl=max(abs(a.y-1.02-.03*sin(a.x*18.+uTb*4.))-.05*(1.-clamp((a.x+.02)/.26,0.,1.)),max(-a.x-.02,a.x-.24)); D=mix(D,vec3(.62,.17,.12),plein(fl,pl)); } }
    // encre encore fraîche derrière la plume
    float fr=exp(-max(rec,0.)*.55)*smoothstep(.06,-.02,W.x-Fn)*step(Fa-.02,W.x); D=mix(D,D*D*1.02,fr*.55);
    c=mix(c,D,vu);
  }
  // cadre gradué et bord de la feuille
  vec2 bo=abs(M)-vec2(3.55,2.10); float ds=max(bo.x,bo.y)+(fbm(M*4.,4)-.5)*.055; float cd=max(abs(M.x)-3.30,abs(M.y)-1.85);
  if(cd>-.12){ c=mix(c,pap,smoothstep(-.001,.001,cd+.075)); c=encre(c,vec3(.25,.16,.12),max(trait(cd+.075,.0022,px),max(trait(cd+.05,.0012,px),trait(cd,.0040,px)))); vec2 am=abs(M)-vec2(3.30,1.85); float al=am.x>am.y?M.y:M.x; if(cd>-.05&&cd<0.) c=encre(c,vec3(.25,.16,.12),step(.5,fract(al*3.))*.9); }
  c*=1.-.28*smoothstep(-.35,.0,ds);
  // la plume et son ombre
  vec2 rel=M-uPlume; float bal=uIncl; vec2 uv; float va; mat2 RR=rot(bal);
  { vec2 p=RR*(rel-vec2(.030,-.034)*smoothstep(0.,.8,length(rel))*1.5-vec2(.004,-.005)); float d=dPlume(p,uv,va); float fl=.010+.055*clamp(p.y,0.,1.2); c*=1.-.46*(1.-smoothstep(-fl*.6,fl,d)); }
  c=mix(vec3(.018,.030,.066)*(.7+.6*fbm(M*3.,4))+vec3(.05,.035,.02)*exp(-max(ds,0.)*2.2),c,plein(ds,px*1.5)); if(ds>0.) c*=mix(.35,1.,smoothstep(0.,.35,ds));
  { vec2 p=RR*rel; float d=dPlume(p,uv,va); if(d<px){ float u=uv.y,x=uv.x,t=clamp((u-.30)/.92,0.,1.); 
      if(va<px){ float w=.17,b=u-abs(x)*1.25; float fi=.5+.5*sin(b*880.+vn(vec2(b*60.,x*30.))*3.),gf=vn(vec2(b*130.,step(0.,x)*9.)); vec3 v=mix(vec3(.030,.070,.170),vec3(.16,.31,.52),smoothstep(.1,.95,gf*.55+.45*(1.-abs(x)/w)));
        v=mix(v,vec3(.62,.72,.80),smoothstep(.20,.0,t)*.55); v*=mix(1.,.80+.34*fi,vis(px,.0035)); v+=vec3(.20,.30,.42)*pow(clamp(.5-x*6.+.2*gf,0.,1.),4.)*.55; 
        vec2 g=uv*22.; vec3 hh=h3(ivec2(floor(g)),77); vec2 o=fract(g)-.25-.5*hh.xy; float ct=length(o)/22.; v=mix(v,vec3(1.,.80,.42),(1.-smoothstep(.0,.0030*(.4+hh.z),ct))*step(.45,hh.z)); 
        v=mix(v,vec3(.92,.68,.32),(1.-smoothstep(0.,.006,-va))*.40*vis(px,.004)); c=mix(c,v,plein(va,px)); }
      float ws=u<.060?mix(.0010,.0135,pow(clamp(u/.060,0.,1.),1.35)):mix(.0125,.0030,smoothstep(.20,1.22,u)); float ha=max(abs(x)-ws,max(-u,u-1.22)); if(ha<px){ float k=clamp(x/ws,-1.,1.); vec3 n=normalize(vec3(rot(-bal)*vec2(k,0.),sqrt(1.-k*k)+.25)); vec3 m=laiton(n,.7)*1.25; vec3 ivo=mix(vec3(.55,.45,.33),vec3(.99,.94,.82),clamp(.55-k*.55,0.,1.)); vec3 s=mix(m,ivo,smoothstep(.070,.078,u)*(1.-smoothstep(.30,.7,u)*.35)); s=mix(s,vec3(.05,.03,.03),trait(x,.0007,px)*step(u,.050)); s=mix(s,vec3(.05,.03,.03),plein(length(uv-vec2(0.,.052))-.0030,px)); s=mix(s,vec3(.07,.05,.06),smoothstep(.024,.012,u)*.9); c=mix(c,s,plein(ha,px)); } }
    float r=length(rel); vec2 g=rel-vec2(.0006,.0012); float go=length(g)-.0030; c=mix(c,vec3(.08,.05,.06),plein(go,px)); c+=vec3(1.,.9,.7)*plein(length(g-vec2(-.0009,.0010))-.0008,px); }
  // lumière d'une bougie hors champ, puis la nuit qui revient par les bords
  float vac=1.+.018*sin(uT*7.3)+.014*sin(uT*11.9+1.); float lu=exp(-dot(q-vec2(-.35,.45),q-vec2(-.35,.45))*.17); c*=mix(vec3(.56,.56,.68),vec3(1.09,1.03,.93),lu)*vac; 
  vec2 w=gl_FragCoord.xy/uR-.5; float vg=dot(w,w); c=mix(c,c*vec3(.20,.24,.42),smoothstep(.16,.62,vg));
  c+=vec3(1.,.72,.34)*.38*exp(-length(q)*2.4)*(1.-smoothstep(.25,.9,uS)); c+=(h3(ivec2(gl_FragCoord.xy),int(uT*24.)).x-.5)*.020; O=vec4(max(c,0.),1.);
}
