import {createRequire} from 'node:module';import fs from 'fs';
const {chromium}=createRequire('/')('playwright');const R='/home/user/overone97/panda-boum/src/',P=k=>`file://${R}pate/${k}.webp`,OUT='/home/user/orbiluce/tools/discord/img/';fs.mkdirSync(OUT,{recursive:true});
const T=JSON.parse(fs.readFileSync('/home/user/orbiluce/tools/discord/nouvelles.json')).armes.tableau;
const N={riz:['Lance-riz','w_riz_3','Dès le début'],baguettes:['Arbalète à baguettes','w_baguettes_3','Dès le début'],sarbacane:['Sarbacane','w_sarbacane_3','Dès le début'],patate:['Lance-patate','w_patate_3','Dès le début'],jaderay:['Rayon de jade','w_jaderay_3','Dès le début'],fusee:['Fusées d\'artifice','w_fusee_6','Dès le palier 5'],dragon:['Tête de dragon','w_dragon_10','Dès le palier 9'],yin:['Croissant Yin','w_yin_8','Pagode, étage 20'],yang:['Soleil Yang','w_yang_8','Pagode, étage 40']};
const css=`@font-face{font-family:L;src:url(file://${R}lilita.woff2)}*{box-sizing:border-box;margin:0}body{font-family:L;color:#3a2618;width:1000px}`;
const dots=n=>[1,2,3,4,5].map(i=>`<i class="${i<=n?'on':''}"></i>`).join('');
const table=`<style>${css}#x{width:1000px;padding:28px;background:#f6e3b8}
h1{font-size:46px;font-weight:400;color:#1d6a43;text-align:center}h2{font-size:22px;font-weight:400;text-align:center;margin:4px 0 18px;color:#7a5634}
.r{display:grid;grid-template-columns:170px 300px repeat(3,1fr);align-items:center;background:#fffaf0;border-radius:18px;margin-top:9px;height:96px;padding:0 14px}
.r.h{background:none;height:58px;font-size:23px;text-align:center;margin:0}.r.h div{display:flex;align-items:center;justify-content:center;gap:8px}.r.h img{height:46px}
.w{height:84px;display:grid;place-items:center}.w img{max-width:150px;max-height:80px}.n{font-size:28px;line-height:1.1;padding-left:8px}.n small{display:block;font-size:18px;color:#93704a;margin-top:4px}
.d{display:flex;gap:6px;justify-content:center}.d i{width:20px;height:20px;border-radius:50%;background:#e6d3a8}.d i.on{background:#2f9e5e}
p{font-size:20px;text-align:center;margin-top:18px;color:#7a5634}</style><div id="x"><h1>Quelle arme pour quoi faire ?</h1><h2>À palier égal, avec 4 pandas qui portent la même arme</h2>
<div class="r h"><div></div><div></div><div><img src="${P('i_boss')}">Boss</div><div><img src="${P('i_arene')}">Clairière</div><div><img src="${P('i_chasse')}">Château</div></div>
${T.map(t=>`<div class="r"><div class="w"><img src="${P(N[t.id][1])}"></div><div class="n">${N[t.id][0]}<small>${N[t.id][2]}</small></div>${['boss','arene','chateau'].map(k=>`<div class="d">${dots(t[k])}</div>`).join('')}</div>`).join('')}
<p>Mesuré sur 41 combats simulés par arme, version 0.61. Un palier de plus compte plus que le type.</p></div>`;
const ban=(t,s,bg,pos,im)=>`<style>${css}#x{position:relative;width:1000px;height:330px;overflow:hidden;background:url(${P(bg)}) ${pos}/cover}#x:after{content:'';position:absolute;inset:0;background:linear-gradient(90deg,#1b140ecc 0,#1b140e99 45%,transparent 72%)}
.t{position:absolute;z-index:3;left:44px;top:0;height:100%;width:560px;display:flex;flex-direction:column;justify-content:center;color:#fff}.t b{font-weight:400;font-size:66px;line-height:1}.t span{font-size:28px;margin-top:14px;color:#ffe9b0}img{position:absolute;z-index:2}</style><div id="x"><div class="t"><b>${t}</b><span>${s}</span></div>${im.map(([k,x,y,h])=>`<img src="${P(k)}" style="left:${x}px;bottom:${y}px;height:${h}px">`).join('')}</div>`;
const SK=[['allumette','Allumette',10,40],['piment','Piment',20,80],['pompier','Pompier',30,130],['forgeron','Forgeron',40,190],['dompteur','Dompteur de feu',50,260],['oeuf','Petit phénix',60,350]];
const bout=`<style>${css}#x{width:1000px;padding:26px 28px 30px;background:#f6e3b8}h1{font-size:46px;font-weight:400;color:#b8401f;text-align:center;margin-bottom:16px}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.c{background:#ffe3bd;border-radius:20px;padding:14px 10px;text-align:center}.c>img{height:170px;max-width:100%}.c b{display:block;font-weight:400;font-size:29px;margin-top:6px}.c span{display:flex;justify-content:center;align-items:center;gap:7px;font-size:25px;color:#7a5634;margin-top:5px}.c span img{height:32px}.c i{font-style:normal;color:#1d7a45}</style><div id="x"><h1>Les skins de la Saison du Phénix</h1><div class="g">
${SK.map(([k,n,b,p])=>`<div class="c"><img src="${P('p_'+k)}"><b>${n}</b><span><i>Dégâts +${b} %</i> · <img src="${P('i_jade')}">${p}</span></div>`).join('')}</div></div>`;
const L={'armes-tableau':table,'saison-boutique':bout,
'b-armes':ban('Les armes','Choisir, fusionner, collectionner','ov_foret','50% 62%',[['p_samourai',690,8,285],['w_dragon_10',560,20,120]]),
'b-progresser':ban('Bien progresser','Les conseils qui comptent vraiment','ov_foret','50% 70%',[['guide_pic',735,10,300]]),
'b-modes':ban('Les modes de jeu','Quoi faire, quand, et pour gagner quoi','ov_foret','50% 45%',[['castle',560,10,220],['dg_0',705,5,310]]),
'b-saison':ban('La Saison','Phénix, Grande Roue et reliques','ov_foret','50% 50%',[['sa_roue',600,55,235],['p_phenix',745,8,285],['sa_or',505,12,130]]),
'b-duel':ban('Duel de châteaux','Joueur contre joueur, à force égale','ov_foret','50% 50%',[['ch_5',560,25,235],['ch_4',765,15,260]]),
'b-videos':ban('Les vidéos','Bandes-annonces et vrai jeu','ov_foret','50% 55%',[['ov_titre',535,45,255]]),
};
const b=await chromium.launch(),p=await b.newPage({viewport:{width:1000,height:1200},deviceScaleFactor:1.6});
for(const [k,h] of Object.entries(L)){fs.writeFileSync('/tmp/art/p.html','<meta charset=utf8>'+h);await p.goto('file:///tmp/art/p.html');await p.waitForTimeout(250);await p.locator('#x').screenshot({path:OUT+k+'.jpg',type:'jpeg',quality:88})}
await b.close();
