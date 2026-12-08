'use strict';
/* ===== Utilities ===== */
const DAY=864e5, LOAN_DAYS=14, MAX_RENEW=2, FINE=0.5;
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d.getTime()};
const fmt=t=>new Date(t).toLocaleDateString('en-US',{month:'short',day:'2-digit',year:'numeric'});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=(s,r=document)=>r.querySelector(s);
const uid=p=>p+Math.random().toString(36).slice(2,8);

/* ===== Repository layer: swap load/save for API calls later ===== */
const Repo={
 KEY:'lms.v1',
 seed(){const t=today();return{
  books:[
   {id:'b1',title:'The Design of Everyday Things',author:'Don Norman',isbn:'9780465067107',cat:'Design',copies:5,maint:0},
   {id:'b2',title:'A Brief History of Time',author:'Stephen Hawking',isbn:'9780553380163',cat:'Science',copies:3,maint:0},
   {id:'b3',title:'The Midnight Library',author:'Matt Haig',isbn:'9780525559474',cat:'Fiction',copies:4,maint:0},
   {id:'b4',title:'Sapiens',author:'Yuval Noah Harari',isbn:'9780062316097',cat:'History',copies:2,maint:1},
   {id:'b5',title:'Clean Code',author:'Robert C. Martin',isbn:'9780132350884',cat:'Technology',copies:3,maint:0},
   {id:'b6',title:'Things Fall Apart',author:'Chinua Achebe',isbn:'9780385474542',cat:'Fiction',copies:2,maint:0}],
  members:[{id:'m1',name:'Alex Mwangi'},{id:'m2',name:'Maya Patel'},{id:'m3',name:'Brian Kiprop'},{id:'m4',name:'Amina Yusuf'},{id:'m5',name:'Tom Okello'}],
  loans:[
   {id:'l1',bookId:'b3',memberId:'m2',issued:t-7*DAY,due:t+7*DAY,returned:null,renewals:0},
   {id:'l2',bookId:'b2',memberId:'m1',issued:t-20*DAY,due:t-6*DAY,returned:null,renewals:0},
   {id:'l3',bookId:'b2',memberId:'m3',issued:t-14*DAY,due:t,returned:null,renewals:0},
   {id:'l4',bookId:'b2',memberId:'m4',issued:t-10*DAY,due:t+4*DAY,returned:null,renewals:1},
   {id:'l5',bookId:'b1',memberId:'m1',issued:t-5*DAY,due:t+9*DAY,returned:null,renewals:0},
   {id:'l6',bookId:'b5',memberId:'m5',issued:t-30*DAY,due:t-16*DAY,returned:t-12*DAY,renewals:0}],
  reservations:[]}},
 load(){try{const r=localStorage.getItem(this.KEY);if(r)return JSON.parse(r)}catch(e){}return this.seed()},
 save(d){try{localStorage.setItem(this.KEY,JSON.stringify(d))}catch(e){}}
};

/* ===== State + selectors ===== */
const S={data:Repo.load(),role:'member',view:'dashboard',q:'',cat:'All',tab:'All',me:null,user:null};
const commit=()=>Repo.save(S.data);
const active=()=>S.data.loans.filter(l=>!l.returned);
const book=id=>S.data.books.find(b=>b.id===id);
const member=id=>S.data.members.find(m=>m.id===id);
const out=b=>active().filter(l=>l.bookId===b.id).length;
const avail=b=>Math.max(0,b.copies-b.maint-out(b));
const reserved=b=>S.data.reservations.filter(r=>r.bookId===b.id);
const status=b=>b.maint>=b.copies?'Maintenance':avail(b)>0?'Available':reserved(b).length?'Reserved':'Checked Out';
const overdue=l=>!l.returned&&l.due<today();
const daysLate=l=>Math.max(0,Math.round((((l.returned)||today())-l.due)/DAY));
const lstat=l=>l.returned?['Returned','n']:overdue(l)?['Overdue','e']:l.due===today()?['Due today','w']:['Active',''];
const scope=()=>S.role==='member'?S.data.loans.filter(l=>l.memberId===S.me):S.data.loans;
const isLib=()=>S.role==='librarian';
const bcls=s=>({Available:'',Reserved:'w','Checked Out':'w',Maintenance:'n'}[s]);

/* ===== Feedback + dialogs ===== */
function toast(msg,err){const t=document.createElement('div');t.className='toast'+(err?' e':'');t.textContent=msg;$('#toasts').append(t);setTimeout(()=>t.remove(),3800)}
function open(dlg,html){dlg.innerHTML=html;if(!dlg.open)dlg.showModal();const f=$('input,select,button.p,button',dlg);f&&f.focus()}
const close=()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close());
function confirmBox(title,msg,label,fn,danger){
 open($('#modal'),`<div class="dg" role="alertdialog" aria-labelledby="ct"><h2 id="ct">${esc(title)}</h2><p class="sub">${esc(msg)}</p><div class="acts"><button class="btn" data-close>Cancel</button><button class="btn ${danger?'d':'p'}" id="cok">${esc(label)}</button></div></div>`);
 $('#cok').onclick=()=>{close();fn()};
}

/* ===== Domain actions ===== */
function borrow(bookId,memberId){
 const b=book(bookId),m=member(memberId);
 if(!b||!m)return toast('Choose a member to borrow for.',1);
 if(avail(b)<1)return toast(`No copies of “${b.title}” are available. Reserve it instead.`,1);
 if(active().some(l=>l.bookId===bookId&&l.memberId===memberId))return toast(`${m.name} already has this book on loan.`,1);
 if(active().filter(l=>l.memberId===memberId).some(overdue))return toast(`${m.name} has overdue items. Return them first.`,1);
 if(active().filter(l=>l.memberId===memberId).length>=5)return toast(`${m.name} reached the limit of 5 loans.`,1);
 const t=today();S.data.loans.push({id:uid('l'),bookId,memberId,issued:t,due:t+LOAN_DAYS*DAY,returned:null,renewals:0});
 S.data.reservations=S.data.reservations.filter(r=>!(r.bookId===bookId&&r.memberId===memberId));
 commit();toast(`Borrowed “${b.title}”. Due ${fmt(t+LOAN_DAYS*DAY)}.`);render();
}
function giveBack(id){
 const l=S.data.loans.find(x=>x.id===id);l.returned=today();commit();
 const late=daysLate(l);toast(late?`Returned late by ${late} day(s). Fine: $${(late*FINE).toFixed(2)}.`:`Returned “${book(l.bookId).title}” on time.`,late>0);render();
}
function renew(id){
 const l=S.data.loans.find(x=>x.id===id),b=book(l.bookId);
 if(overdue(l))return toast('Overdue loans can’t be renewed. Return the book first.',1);
 if(l.renewals>=MAX_RENEW)return toast(`Renewal limit of ${MAX_RENEW} reached.`,1);
 if(reserved(b).some(r=>r.memberId!==l.memberId))return toast('Another member has reserved this book.',1);
 l.due+=LOAN_DAYS*DAY;l.renewals++;commit();toast(`Renewed. New due date ${fmt(l.due)}.`);render();
}
function reserve(bookId){
 const b=book(bookId);if(avail(b)>0)return toast('Copies are available. Borrow it instead.',1);
 const mid=S.me;if(S.data.reservations.some(r=>r.bookId===bookId&&r.memberId===mid))return toast('You already reserved this book.',1);
 S.data.reservations.push({bookId,memberId:mid,at:today()});commit();toast(`Reserved “${b.title}”. We’ll hold the next copy.`);render();
}

/* ===== Views ===== */
const NAV=[['dashboard','▦','Dashboard'],['catalog','📖','Book Catalog'],['circulation','⇄','Circulation & Loans'],['members','👥','Members'],['inventory','🗄','Inventory']];
function renderNav(){
 $('#nav').innerHTML=NAV.map(([k,i,n])=>`<button data-view="${k}" ${S.view===k?'aria-current="page"':''}><span aria-hidden="true">${i}</span>${n}${k==='circulation'?`<span class="pill">${active().length}</span>`:''}</button>`).join('');
 document.querySelectorAll('[data-role]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.role===S.role));
 $('#addBtn').hidden=!isLib();renderAuth();
}
function loanRow(l,actions){
 const b=book(l.bookId),[s,c]=lstat(l);
 return `<tr><td><b>${esc(b.title)}</b></td><td>${esc(member(l.memberId).name)}</td><td>${fmt(l.issued)}</td><td>${fmt(l.due)}</td><td><span class="badge ${c}">${s}</span>${overdue(l)?` <small style="color:var(--red-i)">$${(daysLate(l)*FINE).toFixed(2)}</small>`:''}</td>${actions?`<td style="white-space:nowrap">${actions(l)}</td>`:''}</tr>`;
}
const head=(k,t,s,extra='')=>`<div class="hd"><div><div class="kicker">${k}</div><h1>${t}</h1><p class="sub">${s}</p></div>${extra}</div>`;
const loanActs=l=>l.returned?'':`<button class="btn sm" data-act="renew" data-id="${l.id}">Renew</button> ${isLib()?`<button class="btn sm p" data-act="return" data-id="${l.id}">Return</button>`:''}`;

function dashboard(){
 const L=scope(),A=L.filter(l=>!l.returned),tc=S.data.books.reduce((n,b)=>n+b.copies,0);
 const st=[['📗','var(--green-50)','Total Books',isLib()?tc.toLocaleString():S.data.books.length,`${S.data.books.length} titles`],
  ['⇄','var(--teal)','Active Loans',A.length,`${L.length-A.length} returned`],
  ['🕒','var(--amber)','Due Today',A.filter(l=>l.due===today()).length,'Return before closing'],
  ['⚠','var(--red)','Overdue Items',A.filter(overdue).length,`$${(A.filter(overdue).reduce((n,l)=>n+daysLate(l)*FINE,0)).toFixed(2)} in fines`]];
 const rec=[...L].sort((a,b)=>b.issued-a.issued).slice(0,6);
 return head(new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}),`Good ${new Date().getHours()<12?'morning':new Date().getHours()<18?'afternoon':'evening'}${S.user?', '+S.user.name.split(' ')[0]:''}`,'Here’s what’s happening across your library today.','<button class="btn" data-view="catalog">Browse catalog ›</button>')+
 `<div class="stats">${st.map(s=>`<div class="card stat"><div class="t"><span class="ic" style="background:${s[1]}" aria-hidden="true">${s[0]}</span>${s[2]}</div><b>${s[3]}</b><small style="color:var(--mut)">${s[4]}</small></div>`).join('')}</div>
 <section class="card"><div class="cap" style="display:flex;justify-content:space-between"><div><h2>Recent circulation</h2><p class="sub">Latest borrowing and return activity</p></div><button class="btn sm" data-view="circulation">View all</button></div>
 <div class="tw"><table class="tbl"><caption hidden>Recent circulation</caption><thead><tr><th scope="col">Book title</th><th scope="col">Member</th><th scope="col">Issue date</th><th scope="col">Due date</th><th scope="col">Status</th></tr></thead><tbody>${rec.map(l=>loanRow(l)).join('')||`<tr><td colspan="5"><div class="empty"><b>No activity yet</b>Borrow a book to see it here.</div></td></tr>`}</tbody></table></div></section>`;
}
function filtered(){
 const q=S.q.trim().toLowerCase();
 return S.data.books.filter(b=>!b.archived&&(S.cat==='All'||b.cat===S.cat)&&(S.tab==='All'||status(b)===S.tab)&&(!q||[b.title,b.author,b.isbn,b.cat].some(v=>v.toLowerCase().includes(q.replace(/-/g,'')))||b.isbn.includes(q.replace(/-/g,''))));
}
const dashIsbn=i=>i.length===13?`${i.slice(0,3)}-${i[3]}-${i.slice(4,7)}-${i.slice(7,12)}-${i[12]}`:i;
function bookCard(b){
 const s=status(b),a=avail(b),ini=b.title.split(' ').filter(w=>w.length>2||/^[A-Z]/.test(w)).slice(0,2).map(w=>w[0]).join('').toUpperCase();
 const btn=s==='Maintenance'?'':a>0?`<button class="btn sm p" data-act="borrow" data-id="${b.id}">Borrow</button>`:`<button class="btn sm" data-act="reserve" data-id="${b.id}" ${isLib()?'disabled title="Switch to Member view to reserve"':''}>Reserve</button>`;
 return `<article class="card book"><div class="cover" aria-hidden="true"><span>CHEPKOILEL PRESS</span><i>${esc(ini)}</i><span>${esc(b.author.toUpperCase())}</span></div>
 <div class="bi"><div class="r"><span>${esc(b.cat.toUpperCase())}</span><span class="badge ${bcls(s)}">${s}</span></div>
 <h3><a href="#" data-act="detail" data-id="${b.id}" style="color:inherit;text-decoration:none">${esc(b.title)}</a></h3><p>by ${esc(b.author)}</p><p class="isbn">ISBN ${dashIsbn(b.isbn)}</p>
 <div class="bf"><span>${a} of ${b.copies} copies available</span>${btn}</div></div></article>`;
}
function catalog(){
 const cats=['All',...new Set(S.data.books.filter(b=>!b.archived).map(b=>b.cat))],list=filtered();
 const tabs=['All','Available','Checked Out','Reserved','Maintenance'];
 return head('LIBRARY COLLECTION','Book catalog',`Browse and manage ${S.data.books.filter(b=>!b.archived).length} titles in your collection.`,'<button class="btn" data-act="export">⇪ Export catalog</button>')+
 `<section class="card"><div class="tools"><label class="search" style="margin:0;flex:1;min-width:220px"><span aria-hidden="true">🔍</span><input id="csearch" type="search" value="${esc(S.q)}" placeholder="Search books, authors, or ISBN…" aria-label="Search books" style="margin:0;border:0;padding:0;height:100%"></label>
 <select class="sel" id="ccat" aria-label="Category">${cats.map(c=>`<option ${c===S.cat?'selected':''} value="${esc(c)}">${c==='All'?'All categories':esc(c)}</option>`).join('')}</select></div>
 <div class="tabs" role="group" aria-label="Availability">${tabs.map(t=>`<button data-tab="${t}" aria-pressed="${S.tab===t}">${t}${t==='All'?' '+S.data.books.filter(b=>!b.archived).length:''}</button>`).join('')}</div></section>
 <p class="sub" style="margin-top:20px" aria-live="polite">Showing ${list.length} title${list.length===1?'':'s'}</p>
 ${list.length?`<div class="grid">${list.map(bookCard).join('')}</div>`:`<div class="card empty" style="margin-top:16px"><b>No books match your search</b>Try a different title, author or ISBN, or clear the filters.<br><br><button class="btn" data-act="clear">Clear filters</button></div>`}`;
}
function circulation(){
 const A=scope().filter(l=>!l.returned),H=scope().filter(l=>l.returned);
 const tbl=(rows,acts,e)=>`<div class="tw"><table class="tbl"><thead><tr><th scope="col">Book title</th><th scope="col">Member</th><th scope="col">Issue date</th><th scope="col">Due date</th><th scope="col">Status</th>${acts?'<th scope="col">Actions</th>':''}</tr></thead><tbody>${rows.map(l=>loanRow(l,acts)).join('')||`<tr><td colspan="6"><div class="empty"><b>${e}</b></div></td></tr>`}</tbody></table></div>`;
 return head('CIRCULATION',S.role==='member'?'My loans':'Circulation & loans','Renew eligible loans, return books and track due dates.',isLib()?'<button class="btn p" data-act="borrowPick">Check out a book</button>':'')+
 `<section class="card"><div class="cap"><h2>Active loans (${A.length})</h2></div>${tbl(A.sort((a,b)=>a.due-b.due),loanActs,'No active loans')}</section>
 <section class="card" style="margin-top:20px"><div class="cap"><h2>Returned</h2></div>${tbl(H,null,'No returned items')}</section>`;
}
function members(){
 if(!isLib())return head('MEMBERS','Members','Account details and fines.')+`<div class="card empty"><b>Members are managed by librarians</b>Switch to Librarian view to see borrowers.</div>`;
 const rows=S.data.members.map(m=>{const A=active().filter(l=>l.memberId===m.id),od=A.filter(overdue),fine=od.reduce((n,l)=>n+daysLate(l)*FINE,0);
  return `<tr><td><b>${esc(m.name)}</b></td><td>${A.length}</td><td>${od.length?`<span class="badge e">${od.length} overdue</span>`:'<span class="badge">Good standing</span>'}</td><td>$${fine.toFixed(2)}</td></tr>`}).join('');
 return head('MEMBERS','Members','Active borrowers, loan counts and overdue status.')+`<section class="card tw"><table class="tbl"><thead><tr><th scope="col">Member</th><th scope="col">Active loans</th><th scope="col">Status</th><th scope="col">Outstanding fines</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}
function inventory(){
 if(!isLib())return head('INVENTORY','Inventory','Manage book records and copies.')+`<div class="card empty"><b>Inventory is for librarians</b>Switch to Librarian view to add or edit books.</div>`;
 const rows=S.data.books.filter(b=>!b.archived).map(b=>`<tr><td><b>${esc(b.title)}</b><br><small class="sub">${esc(b.author)} · ${dashIsbn(b.isbn)}</small></td><td>${esc(b.cat)}</td><td>${avail(b)} / ${b.copies}${b.maint?` <small class="sub">(${b.maint} in repair)</small>`:''}</td><td><span class="badge ${bcls(status(b))}">${status(b)}</span></td><td style="white-space:nowrap"><button class="btn sm" data-act="edit" data-id="${b.id}">Edit</button> <button class="btn sm" data-act="archive" data-id="${b.id}">Archive</button></td></tr>`).join('');
 return head('LIBRARIAN','Inventory','Add, edit and archive book records.','<button class="btn p" data-act="add">＋ Add book</button>')+`<section class="card tw"><table class="tbl"><thead><tr><th scope="col">Title</th><th scope="col">Category</th><th scope="col">Available / total</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>${rows||`<tr><td colspan="5"><div class="empty"><b>No books yet</b>Add your first book.</div></td></tr>`}</tbody></table></section>`;
}
const VIEWS={dashboard,catalog,circulation,members,inventory};
function render(){renderNav();$('#main').innerHTML=VIEWS[S.view]();const s=$('#csearch');if(s&&S.focusSearch){s.focus();s.setSelectionRange(s.value.length,s.value.length);S.focusSearch=0}}

/* ===== Dialogs: detail, borrow picker, book form ===== */
function detail(id){
 const b=book(id),s=status(b),L=active().filter(l=>l.bookId===id);
 open($('#drawer'),`<div class="dg" role="document" aria-labelledby="dt"><div style="display:flex;justify-content:space-between"><span class="badge ${bcls(s)}">${s}</span><button class="btn sm" data-close aria-label="Close details">✕</button></div>
 <h2 id="dt" style="margin-top:14px;font-size:24px">${esc(b.title)}</h2><p class="sub">by ${esc(b.author)}</p>
 <dl><dt>Category</dt><dd>${esc(b.cat)}</dd><dt>ISBN</dt><dd>${dashIsbn(b.isbn)}</dd><dt>Copies</dt><dd>${avail(b)} available of ${b.copies}</dd><dt>In repair</dt><dd>${b.maint}</dd><dt>Reservations</dt><dd>${reserved(b).length}</dd></dl>
 ${isLib()&&L.length?`<h3>On loan</h3><ul style="padding-left:18px;margin:0">${L.map(l=>`<li>${esc(member(l.memberId).name)} — due ${fmt(l.due)} ${overdue(l)?'<span class="badge e">Overdue</span>':''}</li>`).join('')}</ul>`:''}
 <div class="acts">${avail(b)>0?`<button class="btn p" data-act="borrow" data-id="${id}">Borrow</button>`:!isLib()&&s!=='Maintenance'?`<button class="btn" data-act="reserve" data-id="${id}">Reserve</button>`:''}</div></div>`);
}
function borrowPicker(preId){
 const avl=S.data.books.filter(b=>!b.archived&&avail(b)>0);
 open($('#modal'),`<form class="dg" id="bf" aria-labelledby="bt"><h2 id="bt">Check out a book</h2><p class="sub">Due date is set to ${LOAN_DAYS} days from today.</p>
 <label>Book<select name="b" required>${avl.map(b=>`<option value="${b.id}" ${b.id===preId?'selected':''}>${esc(b.title)} (${avail(b)} left)</option>`).join('')}</select></label>
 <label>Member<select name="m" required><option value="">Select a member…</option>${S.data.members.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label>
 <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn p">Check out</button></div></form>`);
 $('#bf').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);if(!f.get('m'))return toast('Choose a member to borrow for.',1);close();borrow(f.get('b'),f.get('m'))};
}
function bookForm(id){
 const b=id?book(id):{title:'',author:'',isbn:'',cat:'',copies:1,maint:0};
 open($('#modal'),`<form class="dg" id="bk" novalidate aria-labelledby="ft"><h2 id="ft">${id?'Edit book':'Add book'}</h2>
 <label>Title<input name="title" value="${esc(b.title)}" required></label><div class="err" data-e="title"></div>
 <label>Author<input name="author" value="${esc(b.author)}" required></label><div class="err" data-e="author"></div>
 <label>ISBN (10 or 13 digits)<input name="isbn" value="${esc(b.isbn)}" inputmode="numeric" required></label><div class="err" data-e="isbn"></div>
 <label>Category<input name="cat" value="${esc(b.cat)}" list="cats" required></label><datalist id="cats">${[...new Set(S.data.books.map(x=>x.cat))].map(c=>`<option value="${esc(c)}">`).join('')}</datalist><div class="err" data-e="cat"></div>
 <div style="display:flex;gap:12px"><label style="flex:1">Total copies<input name="copies" type="number" min="1" value="${b.copies}"></label><label style="flex:1">In repair<input name="maint" type="number" min="0" value="${b.maint}"></label></div><div class="err" data-e="copies"></div>
 <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn p">${id?'Save changes':'Add book'}</button></div></form>`);
 $('#bk').onsubmit=e=>{
  e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),er={};
  f.title=f.title.trim();f.author=f.author.trim();f.cat=f.cat.trim();f.isbn=f.isbn.replace(/[-\s]/g,'');f.copies=+f.copies;f.maint=+f.maint;
  if(!f.title)er.title='Enter a title.';if(!f.author)er.author='Enter an author.';if(!f.cat)er.cat='Enter a category.';
  if(!/^(\d{9}[\dX]|\d{13})$/.test(f.isbn))er.isbn='Enter a valid 10 or 13 digit ISBN.';
  else if(S.data.books.some(x=>x.isbn===f.isbn&&x.id!==id))er.isbn='This ISBN already exists in the catalog. Edit that record instead.';
  if(!Number.isInteger(f.copies)||f.copies<1)er.copies='Total copies must be at least 1.';
  else if(f.maint<0||f.maint>f.copies)er.copies='Copies in repair must be between 0 and the total.';
  else if(id&&f.copies<out(b)+f.maint)er.copies=`${out(b)} copies are on loan. Total can’t drop below ${out(b)+f.maint}.`;
  document.querySelectorAll('[data-e]').forEach(d=>{const m=er[d.dataset.e]||'';d.textContent=m;const i=e.target.elements[d.dataset.e];i&&i.setAttribute('aria-invalid',!!m)});
  if(Object.keys(er).length){const k=e.target.elements[Object.keys(er)[0]];k&&k.focus();return}
  if(id)Object.assign(b,f);else S.data.books.unshift({id:uid('b'),...f});
  commit();close();toast(id?'Book updated.':`Added “${f.title}”.`);render();
 };
}

/* ===== Authentication (demo only: swap for a real auth API; never store passwords client-side in production) ===== */
const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
function setUser(u){
 S.user=u;S.role=u?u.role:'member';S.me=u?u.memberId:null;
 try{u?localStorage.setItem('lms.session',u.id):localStorage.removeItem('lms.session')}catch(e){}
}
async function initAuth(){
 if(!S.data.users){S.data.users=[
  {id:'u1',name:'Alex Mwangi',email:'alex@chepkoilel.edu',hash:await sha('member123'),role:'member',memberId:'m1'},
  {id:'u2',name:'Library Admin',email:'librarian@chepkoilel.edu',hash:await sha('library123'),role:'librarian',memberId:null}];commit()}
 let id=null;try{id=localStorage.getItem('lms.session')}catch(e){}
 const u=S.data.users.find(x=>x.id===id);if(u)setUser(u);render();
}
function renderAuth(){
 const u=S.user,ini=u?u.name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase():'';
 $('#authArea').innerHTML=u?`<button class="avatar" data-act="account" aria-label="Account: ${esc(u.name)}">${esc(ini)}</button>`:`<button class="btn" data-act="login">Log in</button><button class="btn p" data-act="signup">Create account</button>`;
 $('#roleBox').innerHTML=u?`<small>Signed in as</small><b style="display:block;margin:6px 0">${esc(u.name)}</b><span class="badge">${u.role==='librarian'?'Librarian':'Member'}</span>`:`<small>Browsing as guest</small><p class="sub" style="margin:6px 0 0;font-size:13px">Log in to borrow, reserve and renew books.</p>`;
}
function account(){
 const u=S.user;
 open($('#modal'),`<div class="dg"><h2>Your account</h2><dl><dt>Name</dt><dd>${esc(u.name)}</dd><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Role</dt><dd>${u.role==='librarian'?'Librarian':'Member'}</dd></dl><div class="acts"><button class="btn" data-close>Close</button><button class="btn p" data-act="logout">Sign out</button></div></div>`);
}
function authForm(mode){
 const su=mode==='signup';
 open($('#modal'),`<form class="dg" id="af" novalidate aria-labelledby="at"><h2 id="at">${su?'Create account':'Log in'}</h2><p class="sub">${su?'Join the library as a member.':'Welcome back. Use your university email.'}</p>
 ${su?'<label>Full name<input name="name" autocomplete="name" required></label><div class="err" data-e="name"></div>':''}
 <label>Email<input name="email" type="email" autocomplete="email" required></label><div class="err" data-e="email"></div>
 <label>Password<input name="pw" type="password" autocomplete="${su?'new-password':'current-password'}" required></label><div class="err" data-e="pw"></div>
 ${su?'<label>Confirm password<input name="pw2" type="password" autocomplete="new-password" required></label><div class="err" data-e="pw2"></div>':'<p class="sub" style="font-size:13px;margin-top:14px">Demo accounts: librarian@chepkoilel.edu / library123, alex@chepkoilel.edu / member123</p>'}
 <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn p">${su?'Create account':'Log in'}</button></div>
 <p class="sub" style="text-align:center;margin:16px 0 0;font-size:14px">${su?'Have an account?':'New here?'} <a href="#" data-act="${su?'login':'signup'}">${su?'Log in':'Create account'}</a></p></form>`);
 $('#af').onsubmit=async e=>{
  e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),er={},em=(f.email||'').trim().toLowerCase();
  if(su&&!(f.name||'').trim())er.name='Enter your full name.';
  if(!/^\S+@\S+\.\S+$/.test(em))er.email='Enter a valid email address.';
  if(!f.pw||(su&&f.pw.length<8))er.pw=su?'Use at least 8 characters.':'Enter your password.';
  if(su&&f.pw!==f.pw2)er.pw2='Passwords don’t match.';
  const ex=S.data.users.find(x=>x.email===em);
  if(!Object.keys(er).length){
   if(su){if(ex)er.email='An account with this email already exists. Log in instead.'}
   else if(!ex||ex.hash!==await sha(f.pw))er.pw='Email or password is incorrect.';
  }
  e.target.querySelectorAll('[data-e]').forEach(d=>{const m=er[d.dataset.e]||'';d.textContent=m;const i=e.target.elements[d.dataset.e];i&&i.setAttribute('aria-invalid',!!m)});
  if(Object.keys(er).length){e.target.elements[Object.keys(er)[0]].focus();return}
  let u=ex;
  if(su){const mid=uid('m');S.data.members.push({id:mid,name:f.name.trim()});u={id:uid('u'),name:f.name.trim(),email:em,hash:await sha(f.pw),role:'member',memberId:mid};S.data.users.push(u);commit()}
  setUser(u);close();render();toast(su?`Welcome, ${u.name.split(' ')[0]}! Your account is ready.`:`Signed in as ${u.name}.`);
 };
}

/* ===== Events (delegated) ===== */
document.addEventListener('click',e=>{
 const t=e.target.closest('[data-view],[data-role],[data-tab],[data-act],[data-close]');if(!t)return;
 if(t.matches('[data-close]'))return close();
 if(t.dataset.view){S.view=t.dataset.view;close();render();$('#main').focus({preventScroll:true});return}
 if(t.dataset.role){S.role=t.dataset.role;if(!isLib()&&S.view==='inventory'||!isLib()&&S.view==='members')S.view='dashboard';render();return toast(`Viewing as ${S.role}.`)}
 if(t.dataset.tab){S.tab=t.dataset.tab;return render()}
 const a=t.dataset.act,id=t.dataset.id;if(['detail','login','signup'].includes(a))e.preventDefault();
 if(a&&!S.user&&['borrow','reserve','renew','return','add','edit','archive','borrowPick'].includes(a)){close();toast('Log in to continue.',1);return authForm('login')}
 ({
  detail:()=>detail(id),add:()=>bookForm(),edit:()=>bookForm(id),login:()=>{close();authForm('login')},signup:()=>{close();authForm('signup')},account,logout:()=>{setUser(null);S.view='dashboard';close();render();toast('Signed out.')},
  borrow:()=>{if(isLib()){close();borrowPicker(id)}else{close();borrow(id,S.me)}},
  borrowPick:()=>borrowPicker(),reserve:()=>{close();reserve(id)},renew:()=>renew(id),
  return:()=>confirmBox('Return this book?','The loan will be closed and any overdue fine calculated.','Return book',()=>giveBack(id)),
  archive:()=>{const b=book(id);if(out(b))return toast(`Can’t archive: ${out(b)} cop${out(b)>1?'ies are':'y is'} on loan.`,1);confirmBox(`Archive “${b.title}”?`,'It will be hidden from the catalog. Loan history is kept.','Archive',()=>{b.archived=true;commit();toast('Book archived.');render()},1)},
  clear:()=>{S.q='';S.cat='All';S.tab='All';render()},
  export:()=>{const csv=['Title,Author,ISBN,Category,Copies,Available,Status',...S.data.books.filter(b=>!b.archived).map(b=>[b.title,b.author,b.isbn,b.cat,b.copies,avail(b),status(b)].map(v=>`"${String(v).replace(/"/g,'""')}"`).join(','))].join('\n');
   const x=document.createElement('a');x.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));x.download='catalog.csv';x.click();toast('Catalog exported.')}
 })[a]?.();
});
document.addEventListener('input',e=>{
 if(e.target.id==='csearch'){S.q=e.target.value;S.focusSearch=1;render()}
 if(e.target.id==='gsearch'){S.q=e.target.value;S.view='catalog';S.focusSearch=0;render()}
});
document.addEventListener('change',e=>{if(e.target.id==='ccat'){S.cat=e.target.value;render()}});
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#gsearch').focus()}});
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close()}));
render();initAuth();
