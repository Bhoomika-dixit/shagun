'use strict';
const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
const money=n=>'₹'+Number(n).toLocaleString('en-IN');
const languages={en:'English',kn:'Kannada',gu:'Gujarati'};
const messages={en:['Thank you!','Your love and blessings mean so much to us.'],kn:['ತುಂಬಾ ಧನ್ಯವಾದಗಳು!','ನಿಮ್ಮ ಪ್ರೀತಿ ಮತ್ತು ಆಶೀರ್ವಾದ ನಮಗೆ ತುಂಬಾ ಅಮೂಲ್ಯ.'],gu:['ખૂબ ખૂબ આભાર!','તમારા આશીર્વાદ અને પ્રેમ અમારા માટે ખૂબ ખાસ છે.']};
const seed={couple:'Aditi & Rohan',upi:'couple@upi',guests:[{name:'Chachi',lang:'gu'},{name:'Meera Aunty',lang:'kn'}],wishes:[{name:'Japan trip',goal:75000},{name:'A little gold',goal:30000}]};
function get(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
let config=get('shagun-mock-setup-v2',seed), gifts=get('shagun-mock-gifts-v2',[]), review=null, logged=false;
try{logged=sessionStorage.getItem('shagun-mock-host')==='yes';}catch{}
function create(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e;}
function txt(id,t){document.getElementById(id).textContent=t;}
function route(){const guest=location.hash==='#guest';$('#guest').hidden=!guest;$('#host').hidden=guest;$('#host-link').toggleAttribute('aria-current',!guest);$('#guest-link').toggleAttribute('aria-current',guest);(guest?$('#guest-link'):$('#host-link')).setAttribute('aria-current','page');if(guest){config=get('shagun-mock-setup-v2',config);paintGuest();guestStep('give',false);}else{paintHostLogin();if(logged)paintLedger();}window.scrollTo(0,0);$('#stage').focus({preventScroll:true});}
function move(hash){if(location.hash===hash)route();else location.hash=hash;}
function svg(icon){const ns='http://www.w3.org/2000/svg';const el=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');el.setAttribute('aria-hidden','true');use.setAttribute('href','#'+icon);el.append(use);return el;}
function field(container,label,key,kind,val){const wrap=create('label');wrap.append(create('span','field',label));const f=create(kind==='select'?'select':'input',kind==='select'?'':'control');f.dataset.key=key;
if(kind==='select'){for(const [code,name] of [['','Not set'],...Object.entries(languages)]){const o=create('option','',name);o.value=code;f.append(o);}}
else{f.type=kind;f.maxLength=70;if(kind==='number'){f.min=1;f.max=99999999;f.step=1;f.inputMode='numeric';f.placeholder='10000';}else{f.placeholder=key==='guest-name'?'e.g. Chachi':'e.g. Japan trip';}}
f.value=val??'';wrap.append(f);container.append(wrap);return f;}
function row(kind,record={}){const div=create('div','editor-row');div.dataset.kind=kind;
if(kind==='guest'){field(div,'Guest name','guest-name','text',record.name);field(div,'Language (optional)','lang','select',record.lang);}
else{field(div,'Wish','wish-name','text',record.name);field(div,'Target (₹)','goal','number',record.goal);}
const rm=create('button','textbtn remove','Remove '+kind);rm.type='button';rm.addEventListener('click',()=>{div.remove();txt('save-status','Unsaved changes');});div.append(rm);document.querySelector(kind==='guest'?'#host-guests':'#host-wishes').append(div);return div;}
function paintSetup(){ $('#couple-name').value=config.couple;$('#upi').value=config.upi;$('#host-guests').replaceChildren();$('#host-wishes').replaceChildren();config.guests.forEach(g=>row('guest',g));config.wishes.forEach(w=>row('wish',w));}
function paintHostLogin(){ $('#host-login').hidden=logged;$('#host-setup').hidden=!logged; }
function storeSetup(){const form=$('#setup-form');if(!form.reportValidity())return false;
const couple=$('#couple-name').value.trim(), upi=$('#upi').value.trim();if(!couple){txt('save-status','Enter the couple’s names.');return false;}
if(upi&&!/^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$/.test(upi)){txt('save-status','Use a sample UPI ID in the format name@provider.');$('#upi').focus();return false;}
const guests=all('#host-guests .editor-row').map(e=>({name:e.querySelector('[data-key=guest-name]').value.trim(),lang:e.querySelector('[data-key=lang]').value})).filter(g=>g.name);
const wishRows=all('#host-wishes .editor-row'), wishes=[];for(const e of wishRows){let f=e.querySelector('[data-key=wish-name]'), n=e.querySelector('[data-key=goal]');const name=f.value.trim(), goal=n.valueAsNumber;if(!name&&!n.value)continue;if(!name||!Number.isInteger(goal)||goal<1){txt('save-status','Add a name and target amount for each wish you keep.');(!name?f:n).focus();return false;}wishes.push({name,goal});}
if(!wishes.length){txt('save-status','Add at least one wish with a target amount.');return false;}
config={couple,upi,guests,wishes};save('shagun-mock-setup-v2',config);txt('save-status','Saved. The guest preview reflects this setup in this browser.');return true;}
function paintGuest(){txt('guest-couple',config.couple);let list=$('#guest-wishes');list.replaceChildren();config.wishes.forEach((w,i)=>{const label=create('label','wish');const input=create('input');input.type='radio';input.name='guest-wish';input.value=String(i);input.required=true;input.checked=i===0;const card=create('div','wishbody');card.append(svg(i===0?'plane':i===1?'gold':'heart'),create('span','dot'),create('strong','',w.name),create('small','','Target '+money(w.goal)));label.append(input,card);list.append(label);});}
function guestStep(step,scroll=true){['give','review','thanks'].forEach(s=>$('#guest-'+s).hidden=s!==step);if(scroll){$('#guest-'+step).scrollIntoView({block:'start'});const control=$('#guest-'+step).querySelector(step==='give'?'input':'button');if(control)control.focus({preventScroll:true});}}
function normalize(s){return s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();}
function paintLedger(){gifts=get('shagun-mock-gifts-v2',gifts);const box=$('#ledger-list');box.replaceChildren();if(!gifts.length){box.append(create('p','empty','No demo gifts yet. Try a gift from the guest view.'));return;}for(const g of gifts){const el=create('article','entry'), top=create('div','entry-top'), left=create('div');left.append(create('strong','',g.name||'Anonymous guest'),create('span','',g.wish));top.append(left,create('b','',money(g.amount)));el.append(top);if(g.note)el.append(create('p','',g.note));box.append(el);}}
$('#login-form').addEventListener('submit',e=>{e.preventDefault();logged=true;try{sessionStorage.setItem('shagun-mock-host','yes');}catch{}paintSetup();paintHostLogin();paintLedger();});
$('#logout').addEventListener('click',()=>{logged=false;try{sessionStorage.removeItem('shagun-mock-host');}catch{}paintHostLogin();$('#host-email').focus();});
$('#add-guest').addEventListener('click',()=>row('guest').querySelector('input').focus());
$('#add-wish').addEventListener('click',()=>row('wish').querySelector('input').focus());
$('#setup-form').addEventListener('submit',e=>{e.preventDefault();storeSetup();});
$('#preview-guest').addEventListener('click',()=>{if(storeSetup())move('#guest');});
$('#give-form').addEventListener('submit',e=>{e.preventDefault();const wish=config.wishes[Number(new FormData(e.currentTarget).get('guest-wish'))],amount=$('#gift-amount').valueAsNumber;if(!wish||!Number.isInteger(amount)||amount<1||amount>99999999)return;const name=$('#guest-name').value.trim();const matches=name?config.guests.filter(g=>normalize(g.name)===normalize(name)):[];const lang=matches.length===1&&Object.hasOwn(languages,matches[0].lang)?matches[0].lang:'en';review={name,wish:wish.name,amount,lang,note:$('#blessing').value.trim()};txt('review-wish',wish.name);txt('review-total',money(amount));txt('review-payee',config.upi?'Sample payee: '+config.upi:'No sample UPI ID set. This is still a simulated payment.');$('#confirm-gift').disabled=false;guestStep('review');});
$('#edit-gift').addEventListener('click',()=>guestStep('give'));
$('#confirm-gift').addEventListener('click',()=>{if(!review||$('#confirm-gift').disabled)return;$('#confirm-gift').disabled=true;const gift=review;review=null;gifts=[gift,...get('shagun-mock-gifts-v2',gifts)].slice(0,50);save('shagun-mock-gifts-v2',gifts);const words=messages[gift.lang];$('#thanks-title').lang=gift.lang;$('#thanks-line').lang=gift.lang;txt('thanks-title',words[0]);txt('thanks-line',words[1]);txt('thanks-couple','With love, '+config.couple);txt('receipt-wish',gift.wish);txt('receipt-amount',money(gift.amount));guestStep('thanks');});
$('#another-gift').addEventListener('click',()=>{$('#give-form').reset();guestStep('give');});
window.addEventListener('hashchange',route);if(logged)paintSetup();route();
