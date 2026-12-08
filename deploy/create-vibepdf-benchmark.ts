import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
async function main(){
const root='D:/VibePDF/benchmarks';mkdirSync(root,{recursive:true});const directory=mkdtempSync(path.join(root,'review-20261018-'));
const facts=[
 ['name','Alex Martin'],['subtitle','Designer produit - CV fictif pour benchmark'],
 ['heading','CONTACT'],['contact','alex.martin@example.invalid | 07 00 00 00 00 | Lyon'],['registration','SIRET : 12345678900011'],
 ['heading','PROFIL'],['profile','Designer produit avec 6 ans de pratique en recherche utilisateur et interfaces accessibles.'],
 ['heading','EXPERIENCE'],['job','2022-2026 | Atelier Atlas | Lead Product Designer'],['result','Application de mobilite : 12 entretiens, 4 ateliers et 3 prototypes testes.'],['metric','Resultats : conversion +18 %, support -22 %, equipe de 5 personnes.'],
 ['job','2020-2022 | Studio Boreal | UX Designer'],['result','Parcours de reservation pour 3 villes, 2 langues et 8 tests utilisateurs.'],['metric','Resultats : abandon du formulaire -15 %, satisfaction 4,6/5.'],
 ['heading','PROJETS'],['project','ORION | Tableau de bord : 24 indicateurs, export CSV et navigation clavier.'],['project','RIVAGE | Service culturel : billetterie mobile, tarifs sociaux et 6 partenaires.'],
 ['heading','COMPETENCES'],['skills','Recherche, prototypage, design system, accessibilite WCAG, Figma, HTML et CSS.'],
 ['heading','FORMATION ET LANGUES'],['education','2018-2020 | Master Design numerique | Universite de Lyon.'],['languages','Francais courant | Anglais C1 | Espagnol B1.'],
 ['heading','ENGAGEMENT'],['volunteer','Benevole : 20 ateliers numeriques pour 60 participants en 2025.'],['note','Toutes les identites, coordonnees et donnees de ce document sont fictives.']
].map(([kind,text],index)=>({id:`fact-${index+1}`,kind,text}));
const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),page=pdf.addPage([595,842]);let y=790;
for(const fact of facts){const size=fact.kind==='name'?22:fact.kind==='heading'?12:10.5,f=fact.kind==='name'||fact.kind==='heading'?bold:font;if(fact.kind==='heading')y-=9;const lines:string[]=[];let line='';for(const word of fact.text.split(' ')){if(line&&f.widthOfTextAtSize(line+' '+word,size)>490){lines.push(line);line='';}line+=(line?' ':'')+word;}if(line)lines.push(line);for(const text of lines){page.drawText(text,{x:50,y,size,font:f,color:rgb(.08,.09,.12)});y-=size*1.45;}y-=4;}
if(y<30)throw new Error('Fixture overflows');const native=path.join(directory,'cv-native.pdf');writeFileSync(native,await pdf.save());
const poppler=process.env.VIBEPDF_PDFTOPPM!;execFileSync(poppler,['-singlefile','-scale-to','2000','-png',native,path.join(directory,'cv-scan-source')]);
const scan=await PDFDocument.create(),image=await scan.embedPng(readFileSync(path.join(directory,'cv-scan-source.png')));scan.addPage([595,842]).drawImage(image,{x:0,y:0,width:595,height:842});writeFileSync(path.join(directory,'cv-scan.pdf'),await scan.save());
const prompts={remove:'Supprime uniquement la ligne SIRET : 12345678900011. Conserve toutes les autres informations, notamment le telephone et les deux experiences.',redesign:'Recompose entierement ce CV en une mise en page professionnelle illustree a deux colonnes, avec des dessins vectoriels editables. Conserve toutes les informations, les chiffres et une seule page. Ne remplace pas la page par une image. Livre le PDF modifie.',scan:'Supprime uniquement la ligne SIRET : 12345678900011 de ce CV scanne. Conserve le telephone et tout le reste. Livre le PDF modifie, avec un repli image clairement annonce si necessaire.'};
const hash=(file:string)=>createHash('sha256').update(readFileSync(file)).digest('hex');
writeFileSync(path.join(directory,'protocol.json'),JSON.stringify({registeredBeforeTrials:true,date:new Date().toISOString(),facts,prompts,inputs:{native:{file:native,sha256:hash(native)},scan:{file:path.join(directory,'cv-scan.pdf'),sha256:hash(path.join(directory,'cv-scan.pdf'))}},criteria:{remove:'No SIRET label or digits in extracted output; all other facts retained; visually removed; original unchanged',redesign:'All 25 facts retained, one page, two columns, native editable text, vector drawings, no overlaps or clipped text, real downloaded PDF; one final confirmation',scan:'Target absent visually and from text; all other source information retained visually; fallback disclosed',limits:'No paid plan, no new account or card; six minutes per AI request; access barriers and unsupported functions are not counted as technical failures'},competitors:['VibePDF local studio-key mode','Sejda free web','PDFgear free web','Adobe Acrobat free web','Foxit web free trial access','Canva PDF free access']},null,2));
writeFileSync(path.join(root,'latest-review.json'),JSON.stringify({directory},null,2));console.log(JSON.stringify({directory,facts:facts.length,bottom:y}));}
void main();
