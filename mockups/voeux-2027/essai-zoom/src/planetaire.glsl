// ── Du planétaire à l'étoile. Tout est exprimé en L, coordonnées centrées sur l'étoile visée : la précision reste entière à toutes les échelles.
uniform vec2 uOff; uniform float uAng, uVit;
uniform vec4 uG[8]; uniform vec4 uGp[8]; uniform vec4 uP[5]; uniform vec4 uC[30]; uniform vec4 uF[14];
out vec4 O;
const float R=.42; const vec2 GC=vec2(.118,-.126); const float INCL=.30, PENTE=-.17; const float RP=.0014;
const vec3 AXE=vec3(.2425,.9430,.2281);
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
float dRoue(vec2 p,float N,float r,float th,float ns){
  float rad=length(p),a=atan(p.y,p.x)-th,m=r*2./N;
  float dent=clamp(cos(a*N)*1.9,-1.,1.),d=(rad-(r+m*.92*dent))*.72;
  float seg=TAU/ns,as=mod(a+seg*.5,seg)-seg*.5,ray=abs(sin(as))*rad-r*(.040+.030*smoothstep(.35,.8,rad/r));
  float trou=max(max(rad-.79*r,.25*r-rad),-ray);
  d=max(d,-trou); d=max(d,.075*r-rad); return d;
}
vec3 fondCiel(vec2 q,float px){
  vec2 p=q*.9+vec2(uT*.004,0.);
  float n=fbm(p*1.3+3.,5),m=fbm(p*2.6+n*1.6+11.,5);
  vec3 c=mix(vec3(.012,.026,.070),vec3(.050,.105,.215),smoothstep(.30,.78,n)); c+=vec3(.10,.13,.19)*smoothstep(.52,.86,m)*.75;
  for(int k=0;k<3;k++){ float f=9.*pow(1.9,float(k)); vec2 g=q*f+float(k)*7.7; ivec2 i=ivec2(floor(g)); vec3 h=h3(i,40+k); vec2 o=fract(g)-.06-.88*h.xy; float r=length(o)/f;
    float b=pow(h.z,11.)*1.5; c+=mix(vec3(.75,.85,1.),vec3(1.,.86,.62),step(.6,h.x))*b*(exp(-r*r/(px*px*2.2+1.5e-6*b))*(.65+.35*sin(uT*(1.+h.y*2.)+h.x*40.))); }
  return c;
}
vec3 planete(int t,vec2 p,float r,inout float cov,float px){
  vec2 e=p/r; float l=length(e); cov=plein(l*r-r,px); if(cov<=0.) return vec3(0); 
  float z=sqrt(max(0.,1.-l*l)); vec3 n=vec3(e,z); vec2 s=e/(.55+.45*z)+vec2(uT*.03,0.); vec3 c;
  if(t==0){ float f=fbm(s*3.,5),k=0.; for(int j=0;j<3;j++){ vec2 g=s*(2.4+float(j)*2.6); vec3 h=h3(ivec2(floor(g)),60+j); float d=length(fract(g)-.35-.3*h.xy)/(.12+.22*h.z); k+=smoothstep(1.25,1.,d)*smoothstep(.72,1.,d)*.5-smoothstep(1.,.5,d)*.22; } c=vec3(.80,.81,.80)*(.72+.30*f+k*.38); }
  else if(t==1){ float f=fbm(s*vec2(2.,3.6)+fbm(s*2.6,4)*1.5,5); c=mix(vec3(.05,.15,.32),vec3(.45,.68,.80),smoothstep(.35,.75,f)); }
  else if(t==2){ float b=s.y*5.5+fbm(s*vec2(1.5,5.),4)*1.4; c=mix(vec3(.62,.42,.20),vec3(.95,.80,.52),.5+.5*sin(b*2.6)); }
  else if(t==3){ float f=fbm(s*3.2+5.,5); c=mix(vec3(.36,.12,.07),vec3(.80,.40,.22),f)*1.05; c=mix(c,vec3(.93,.85,.78),smoothstep(.80,.92,e.y+f*.15)); }
  else { float f=fbm(s*2.8+9.,5); c=mix(vec3(.05,.20,.18),vec3(.40,.62,.46),smoothstep(.35,.7,f)); }
  float d=clamp(dot(n,normalize(vec3(-.55,.55,.63))),0.,1.); c*=.10+1.15*smoothstep(0.,.95,d); c+=vec3(.10,.20,.42)*pow(1.-z,3.)*.7; c+=vec3(1.,.9,.7)*pow(d,60.)*.25; return c;
}
void anneau(vec2 p,float r,bool avant,float px,inout vec3 c){
  vec2 u=rot(PENTE)*p; if((u.y<0.)!=avant) return; vec2 e=vec2(u.x,u.y/INCL); float l=length(e),g=length(vec2(e.x,e.y/INCL))/l,d=(l-r)/g;
  c*=1.-.35*(1.-smoothstep(0.,.018,abs(d+.008)));
  float a=trait(d,.0032,px); float k=clamp(d/.0032,-1.,1.); vec3 m=laiton(normalize(vec3(0.,k,.7)),.5+.5*sin(e.x*7.)); c=mix(c,m*(avant?1.15:.7),a);
}
// Poussière d'or à toutes les échelles : trois octaves qui se relaient, donc une densité constante pendant tout le zoom.
vec3 poussiere(vec2 L,float px){
  float o=log2(1./(px*150.)),b=floor(o); vec3 c=vec3(0);
  for(int k=-1;k<3;k++){ float n=b+float(k),f=exp2(n),w=smoothstep(0.,1.,1.5-abs(n-o+.1)*.75); if(w<=0.) continue;
    vec2 g=L*f*1.7; ivec2 i=ivec2(floor(g)); vec3 h=h3(i,int(n)+200); vec2 e=fract(g)-.2-.6*h.xy; float r=length(e)/f/1.7,tl=px*(.7+1.6*h.z*h.z);
    float ec=pow(.5+.5*sin(h.x*50.+uT*(.6+h.y)),3.); c+=mix(vec3(1.,.80,.42),vec3(.72,.84,1.),step(.72,h.y))*w*step(.35,h.x)*h.z*(.35+.9*ec)*exp(-r*r/(tl*tl)); }
  return c;
}
float etoile4(vec2 p,float l,float k,out float cote){ vec2 a=abs(p); cote=1.; if(a.y>a.x){ a=a.yx; cote=-1.; } vec2 A=vec2(l,0.),B=vec2(k),n=normalize(vec2(B.y-A.y,A.x-B.x)); return dot(a-A,n); }
vec3 facette(vec2 p,float l,float k,float c){ vec2 a=abs(p); vec2 n; if(a.y>a.x) n=normalize(vec2(l-k,k)); else n=normalize(vec2(k,l-k)); return normalize(vec3(n*sign(p)*.95,.9)); }
vec3 globe(vec2 L,vec2 P,float px){
  vec2 e=P/R; float z=sqrt(max(0.,1.-dot(e,e))); vec3 n=vec3(e,z),m=n; vec2 G=L;
  if(uAng!=0.){ float c=cos(uAng),s=sin(uAng); m=n*c+cross(AXE,n)*s+AXE*dot(AXE,n)*(1.-c); G=m.xy*R+GC; }
  float F=smoothstep(.0166,.0150,length(G));                                           // zone de la rosace : la laque y est lisse
  float a=fbm(m.xy*3.1+m.z*2.+4.,5),b=fbm(m.yx*6.4+a*1.4+9.,5);
  vec3 c=mix(vec3(.012,.034,.092),vec3(.040,.115,.250),smoothstep(.25,.8,a)); 
  float voie=exp(-pow(dot(m,normalize(vec3(.62,-.52,.42)))*2.7,2.)); c+=vec3(.12,.17,.30)*voie*smoothstep(.35,.85,b); c+=vec3(.20,.12,.08)*voie*smoothstep(.62,.95,b)*.6;
  // laque : veines fines, à deux échelles qui suivent le zoom
  { float o=log2(1./(px*220.)),q=floor(o),f=o-q; for(int k=0;k<2;k++){ float fr=exp2(q+float(k)),w=k==0?1.-f:f; vec2 gg=G*fr*1.3; gg+=vec2(vn(gg*2.1+5.),vn(gg*2.1+45.))*1.1; float v=abs(vn(gg+q*3.+float(k)*3.)-.5); c+=vec3(.045,.075,.13)*(1.-smoothstep(0.,.030,v))*w*(1.-F)*.55; c*=1.-.10*w*vn(G*fr*5.+20.); } }
  // graticule d'or
  float lat=asin(clamp(dot(m,AXE),-1.,1.)); vec3 ux=normalize(cross(AXE,vec3(0,0,1))),uz=cross(ux,AXE); float lon=atan(dot(m,ux),dot(m,uz)),cl=cos(lat);
  float pas=PI/12.,dla=(abs(fract(lat/pas+.37)-.5)-.5)*pas*R*max(z,.25),dlo=(abs(fract(lon/pas+.42)-.5)-.5)*pas*R*cl*max(z,.25);
  float gr=max(trait(dla,.00042,px),trait(dlo,.00042,px)); 
  vec3 or=laiton(normalize(vec3(-.25,.35,.8)),.6+.4*sin(lon*9.+lat*7.));
  c=mix(c,or*.95,gr*.62*(1.-F));
  // étoiles incrustées
  for(int k=0;k<2;k++){ vec3 g=m*(k==0?9.:17.); ivec3 i=ivec3(floor(g)); vec3 h=h33(i+64*(k+1)); vec3 q=(vec3(i)+.3+.4*h)/(k==0?9.:17.); float ec=abs(length(q)-1.)*(k==0?9.:17.); if(ec>.17) continue; q=normalize(q); vec3 bo=abs(fract(g)-.5); float bd=smoothstep(.5,.36,max(bo.x,max(bo.y,bo.z))); vec2 d=(m-q).xy*R; float t=(k==0?.0062:.0030)*(.30+h.z*h.z*.9);
    if(dot(m-q,m-q)<.01&&length(q.xy*R+GC)>.03){ float ct; float s=etoile4(d,t*1.6,t*.30,ct); c=mix(c,laiton(facette(d,t*1.6,t*.3,ct),.8)*1.25,plein(s,px)); c+=vec3(1.,.8,.45)*.09*bd*exp(-dot(d,d)/(t*t*3.)); } }
  // constellations gravées, dont celle de la Plume, autour de l'étoile visée
  for(int i=0;i<30;i++){ vec4 s=uC[i]; if(s.x>8.) break; float d=segm(G,s.xy,s.zw),w=i<13?.00052:.00036; c*=1.-.35*(1.-smoothstep(0.,.0022,d))*(1.-F); c=mix(c,or*(i<13?1.05:.85),trait(d,w,px)*(i<13?.95:.55)*(1.-F)); }
  for(int i=0;i<14;i++){ vec4 s=uF[i]; if(s.z<=0.) break; vec2 d=G-s.xy; float ct,e4=etoile4(d,s.z,s.z*.24,ct),r=length(d); 
    c=mix(c,or*1.1,trait(r-s.z*.62,s.z*.035,px)*.8); c=mix(c,laiton(facette(d,s.z,s.z*.24,ct),.9)*1.3,plein(e4,px)); c+=vec3(1.,.78,.40)*exp(-r*r/(s.z*s.z*1.3))*(.10+.07*sin(uT*1.4+s.x*90.)); }
  // l'étoile visée : rosace guillochée, bague graduée, étoile à huit branches en or, cabochon
  float r=length(G);
  if(r<.0175&&px<.0012){
    float an=atan(G.y,G.x); vec2 rh=G/max(r,1e-7);
    float cone=pow(abs(dot(rh,normalize(vec2(-.58,.81)))),7.);
    vec3 plat=laiton(normalize(vec3(rh*.10,1.)),.45+.5*cone)*(.50+.75*cone); plat*=.93+.12*vn(vec2(r*52000.,an*3.))*vis(px,.00002)+.05;
    vec3 K=mix(vec3(.018,.050,.125),vec3(.03,.085,.19),cone);
    float ro=smoothstep(.0098,.00985,r)*smoothstep(.0150,.01495,r);
    if(ro>0.){ float g=0.; for(int k=0;k<4;k++){ float v=(r-.0098)/.0052*5.+.95*sin(an*18.+float(k)*PI*.5)*sin((r-.0098)/.0052*PI); g=max(g,trait((abs(fract(v)-.5)-.5)*.00104,.000021,px)); } K=mix(K,laiton(normalize(vec3(rh*.35,.8)),.3+.6*cone)*(.62+.75*cone),g*ro); }
    float disque=plein(r-.0154,px); c=mix(c,K,disque);
    float e1=trait(r-.0152,.00016,px); c=mix(c,laiton(normalize(vec3(rh*clamp((r-.0152)/.00016,-1.,1.),.6)),cone),e1);
    float gra=abs(fract(an/TAU*72.)-.5)-.5,maj=step(.5,abs(fract(an/TAU*12.+.5/6.)-.5)*2.-.667+.5);
    float t1=trait(gra/72.*TAU*r,.000030,px)*step(.0086,r)*step(r,.0092); float gr2=abs(fract(an/TAU*24.)-.5)-.5; t1=max(t1,trait(gr2/24.*TAU*r,.000055,px)*step(.0086,r)*step(r,.0096)); c=mix(c,laiton(normalize(vec3(rh*.3,.8)),.6)*(.75+.6*cone),t1);
    float b=(r-.0080)/.00034; c=mix(c,laiton(normalize(vec3(rh*clamp(b,-1.,1.),.65)),.5+.5*cone),plein(abs(r-.0080)-.00034,px));
    // creux sous l'étoile
    float cr=plein(r-.0077,px); if(cr>0.){ vec3 em=mix(vec3(.010,.028,.085),vec3(.045,.125,.29),smoothstep(.0077,.001,r)); float ray=.5+.5*cos(an*64.); em*=.86+.22*ray*vis(px,r*.05); em*=smoothstep(.0079,.0066,r)*.5+.5; c=mix(c,em,cr);
      float ct; vec2 D=rot(PI*.25)*G; float s2=etoile4(D,.0054,.00118,ct); vec2 om=vec2(.00022,-.00028); float so=min(etoile4(rot(PI*.25)*(G-om),.0054,.00118,ct),etoile4(G-om,.0074,.0014,ct)); c*=1.-.55*(1.-smoothstep(-.0002,.00055,so))*cr;
      vec3 f2=facette(D,.0054,.00118,1.); f2.xy=rot(-PI*.25)*f2.xy+G*70.; f2=normalize(f2); vec3 f1=facette(G,.0074,.0014,1.); f1.xy+=G*55.*vec2(1.,1.)+vec2(.05,-.03)*(vn(G*420.)-.5); f1=normalize(f1); vec2 ax4=abs(G.x)>abs(G.y)?G:G.yx; float bro=vn(vec2(ax4.x*1500.,ax4.y*95000.)),br=.55+.16*bro*vis(px,.000011); c=mix(c,laiton(f2,br)*.92,plein(s2,px));
      float s1=etoile4(G,.0074,.0014,ct); c=mix(c,vec3(.06,.03,.02),trait(s1,.00003,px)*.8); c=mix(c,laiton(f1,br)*(1.16+.10*bro*vis(px,.000011)),plein(s1,px));
      vec2 ab=abs(G); c=mix(c,vec3(1.,.90,.66),trait(min(ab.x,ab.y),.000012,px)*plein(s1,px)*.7);
    }
    float bz=(r-.00153)/.00017; c=mix(c,vec3(.03,.02,.02),(1.-smoothstep(.0017,.0021,r))*.55); c=mix(c,laiton(normalize(vec3(rh*clamp(bz,-1.,1.),.55)),.6+.4*cone)*1.1,plein(abs(r-.00153)-.00017,px));
    vec2 pe=vec2((fract(an/TAU*48.)-.5)/48.*TAU*r,r-.00186); float perle=length(pe)-.000078; vec2 pn=(rh*pe.y+vec2(-rh.y,rh.x)*pe.x)/.000078; c*=1.-.4*(1.-smoothstep(-.00002,.00005,perle+.00001)); c=mix(c,laiton(normalize(vec3(pn,sqrt(max(0.,1.05-dot(pn,pn))))),.7)*1.25,plein(perle,px));
  }
  c+=poussiere(G,px)*(1.-.85*F)*.8;
  // lumière de la sphère
  vec3 l=normalize(vec3(-.45,.62,.64)); float d=clamp(dot(n,l),0.,1.); float li=.34+.86*d; c*=mix(li,1.08,smoothstep(3.,40.,uS));
  float eff=1.-smoothstep(4.,26.,uS); vec3 hv=normalize(vec3(-.62,.56,.80)+vec3(0,0,.35)); c+=vec3(.75,.85,1.)*(pow(clamp(dot(n,hv),0.,1.),260.)*.30+pow(clamp(dot(n,hv),0.,1.),22.)*.055)*eff; c+=vec3(.12,.24,.52)*pow(1.-z,3.2)*.9; c*=mix(1.,smoothstep(0.,.32,z),.65);
  return c;
}
vec4 horizon(vec2 P,bool avant,float px,inout vec3 c){
  vec2 u=rot(PENTE)*P; if((u.y<0.)!=avant) return vec4(0); vec2 e=vec2(u.x,u.y/.20); float l=length(e),g=length(vec2(e.x,e.y/.20))/max(l,1e-5),w=(abs(l-R*1.27)-R*.085)/g;
  if(avant) c*=1.-.45*(1.-smoothstep(0.,.03,(abs(length(vec2(u.x,(u.y+.022)/.20))-R*1.27)-R*.085)/g));
  float ang=atan(e.y,e.x); vec3 h=laiton(normalize(vec3(.0,.35,.8)),.5+.5*sin(ang*3.))*(.72+.55*pow(abs(cos(ang+1.05)),8.)); float t=(abs(fract(ang/TAU*120.)-.5)-.5)/120.*TAU*l; h=mix(h,vec3(.09,.05,.03),trait(t,.0009,px)*step(R*1.28,l)*vis(px,.004)*.8);
  h=mix(h,vec3(1.,.88,.6),(1.-smoothstep(0.,.0022,abs(w)))*.6); return vec4(h*(avant?1.:.55),plein(w,px)); }
void main(){
  vec2 q=(gl_FragCoord.xy*2.-uR)/uR.y/uBase; float pq=2./uR.y/uBase,px=pq/uS; vec2 L=q/uS+uOff,P=L-GC; vec3 c=vec3(0); float rg=length(P);
  if(rg>R-.01||uS<2.){
    c=fondCiel(q*pow(uS,.12),pq);
    // roues dentées, de la plus lointaine à la plus proche
    for(int i=0;i<8;i++){ vec4 g=uG[i],k=uGp[i]; float r=k.x; vec2 p=P-g.xy; if(length(p)>r*1.35+.1) continue;
      float so=dRoue(p-vec2(.030,-.042)*k.z,g.z,r,g.w,k.y); c*=1.-.60*(1.-smoothstep(-.012,.030,so));
      float d=dRoue(p,g.z,r,g.w,k.y); vec2 gd=vec2(dFdx(d),dFdy(d)); gd/=max(length(gd),1e-9); float bi=smoothstep(-.013,0.,d),rad=length(p); vec2 rh=p/max(rad,1e-5);
      float rg1=smoothstep(.004,0.,abs(rad-.885*r))+smoothstep(.004,0.,abs(rad-.17*r)); float cone=pow(abs(dot(rh,normalize(vec2(-.5,.86)))),5.);
      vec3 n=normalize(vec3(gd*bi*1.25+rh*rg1*.35,1.)); float gn=.5+.5*vn(vec2(rad*420.,atan(p.y,p.x)*2.)); vec3 m=laiton(n,mix(.5,gn,vis(px,.0024))*.75+.25*cone)*(.62+.62*cone*(1.-bi)+.25*bi);
      float us=fbm(p*9.+float(i)*4.,4); m*=.72+.5*us; m=mix(m,m*vec3(.55,.75,.72),smoothstep(.60,.80,us)*.35);
      float vi=length(p)-.145*r; m=mix(m,m*.35,trait(vi,.003,px)); 
      m=mix(m,c+vec3(.02,.04,.09),k.w); c=mix(c,m,plein(d,px)); }
    // balancier et son ressort spiral
    { vec2 p=P-vec2(-.50,-.66); float b=sin(uT*3.1)*1.1,rad=length(p),an=atan(p.y,p.x); float d=abs(rad-.165)-.012; float bras=max(abs(dot(p,vec2(-sin(b),cos(b))))-.009,rad-.165); d=min(d,bras); d=min(d,rad-.022);
      c*=1.-.5*(1.-smoothstep(-.01,.03,d+.004)); float sp=(abs(fract(rad/.0125*(1.+.10*sin(uT*3.1))-an/TAU)-.5)-.5)*.0125; float ar=trait(sp,.0013,px)*step(.022,rad)*step(rad,.118); c=mix(c,vec3(.36,.50,.78)*(.7+.6*pow(abs(cos(an+.9)),6.)),ar);
      vec2 gd=vec2(dFdx(d),dFdy(d)); gd/=max(length(gd),1e-9); c=mix(c,laiton(normalize(vec3(gd*smoothstep(-.012,0.,d),.8)),.6)*1.1,plein(d,px)); 
      for(int k=0;k<8;k++){ float t=b+float(k)*TAU/8.; vec2 v=p-vec2(cos(t),sin(t))*.180; c=mix(c,laiton(normalize(vec3(v/.010,.8)),.9),plein(length(v)-.009,px)); } }
    float ro[4]=float[4](.62,.88,1.17,1.50); for(int i=0;i<4;i++) anneau(P,ro[i],false,px,c);
    for(int i=0;i<5;i++) if(uP[i].w<0.){ float cv; vec2 p=P-uP[i].xy; vec3 k=planete(i,p,uP[i].z,cv,px); c=mix(c,k*.72,cv); }
    { vec4 h=horizon(P,false,px,c); c=mix(c,h.rgb,h.a); }
    c*=1.-.6*(1.-smoothstep(R*.98,R*1.28,length(P-vec2(.03,-.045))));
    c+=vec3(.10,.17,.36)*exp(-max(rg-R,0.)*9.)*.45;
  }
  if(rg<R+px) c=mix(c,globe(L,P,px),plein(rg-R,px));
  if(uS<9.){
    // méridien gradué, puis cercle d'horizon
    float an=atan(P.y,P.x); vec2 rh=P/max(rg,1e-5); float a=abs(rg-R*1.105)-R*.052; c*=1.-.5*(1.-smoothstep(-.004,.022,abs(length(P-vec2(.010,-.014))-R*1.105)-R*.052))*step(0.,a);
    vec2 gd=rh*sign(rg-R*1.105); float cone=pow(abs(dot(rh,normalize(vec2(-.58,.81)))),4.); vec3 m=laiton(normalize(vec3(gd*smoothstep(-.007,0.,a)*1.3,1.)),.4+.5*cone)*(.70+.7*cone);
    float g1=(abs(fract(an/TAU*180.)-.5)-.5)/180.*TAU*rg,g2=(abs(fract(an/TAU*36.)-.5)-.5)/36.*TAU*rg; float en=max(trait(g1,.0006,px)*step(R*1.12,rg)*vis(px,.004),trait(g2,.0011,px)*step(R*1.085,rg)); m=mix(m,vec3(.10,.05,.03),en*.8); m=mix(m,vec3(.12,.06,.03),trait(rg-R*1.075,.0008,px)*.7);
    c=mix(c,m,plein(a,px));
    float ro[4]=float[4](.62,.88,1.17,1.50); 
    { vec4 h=horizon(P,true,px,c); c=mix(c,h.rgb,h.a); }
    for(int i=0;i<4;i++) anneau(P,ro[i],true,px,c);
    for(int i=0;i<5;i++) if(uP[i].w>=0.){ float cv; vec2 p=P-uP[i].xy; float r=uP[i].z; c*=1.-.45*(1.-smoothstep(r*.8,r*1.5,length(p-vec2(.016,-.024)))); vec3 k=planete(i,p,r,cv,px); c=mix(c,k,cv);
      if(i==2){ vec2 u=rot(-.42)*p; vec2 e=vec2(u.x,u.y/.24); float l=length(e); float w=(abs(l-r*1.72)-r*.24)*.35; float dv=.75+.35*sin(l/r*42.)*vis(px,r*.05); if(!(length(p)<r&&u.y>0.)) c=mix(c,vec3(.86,.68,.40)*dv,plein(w,px)*.92); } }
  }
  // l'éclat de l'étoile visée, appel au clic puis phare pendant la plongée
  vec2 s=(L)*uS; float rs=length(s),I=(.30+.12*sin(uT*2.2))*(1.-smoothstep(3.,60.,uS))+.55*smoothstep(30.,140.,uS)*(1.-smoothstep(420.,1500.,uS));
  float lm=min(1.,uS/3.+.45); c+=vec3(1.,.80,.46)*I*(exp(-rs*16./lm)*.9+exp(-abs(s.x)*150.)*exp(-abs(s.y)*11.)*.7+exp(-abs(s.y)*150.)*exp(-abs(s.x)*11.)*.7);
  // le cabochon : une fenêtre ronde sur la carte
  float rl=length(L),po=plein(rl-RP,px),al=1.; if(po>0.){ float e=rl/RP,ouv=smoothstep(.06,.42,RP*uS); vec3 v=vec3(1.,.78,.42)*(1.15-.35*e*e); float bord=smoothstep(.80,1.,e); vec2 u=L/RP; float ref=smoothstep(.10,.0,abs(length(u-vec2(.10,-.14))-.86))*smoothstep(-.1,.75,dot(normalize(u),normalize(vec2(-.6,.8)))); vec3 vr=mix(vec3(.16,.08,.03),vec3(1.,.95,.82),ref); float ar=max(1.-ouv,max(bord*.62,ref*.55)*(1.-smoothstep(.9,2.4,RP*uS))); c=mix(c,mix(vr,v,1.-ouv),po); al=mix(1.,ar,po); }
  vec2 w=gl_FragCoord.xy/uR-.5; c*=1.-dot(w,w)*.85*mix(1.,.55,smoothstep(2.,20.,uS));
  c+=(h3(ivec2(gl_FragCoord.xy),int(uT*24.)).x-.5)*.022;
  O=vec4(max(c,0.)*al,al);
}
