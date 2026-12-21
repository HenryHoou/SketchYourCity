import {icon,populateIcons} from './icons.js';
import {start,stop} from './studio.js';

populateIcons();
const $=id=>document.getElementById(id);
const demo='sketcher', pass='citydemo', savedUser='syc.profile';
const login=$('loginForm'),user=$('user'),password=$('password');

function showPassword(show){
  password.type=show?'text':'password';
  $('reveal').setAttribute('aria-label',show?'Hide password':'Show password');
  $('reveal').setAttribute('aria-pressed',String(show));
  $('reveal').firstElementChild.innerHTML=icon(show?'off':'eye');
}
function message(text='',error=false){
  $('loginAlert').textContent=text;
  $('loginAlert').classList.toggle('error',error);
}
function credentials(name=demo){
  showPassword(false);user.value=name;password.value=pass;message();
}
function storage(key){
  try{return localStorage.getItem(key)}catch{return null}
}
credentials(storage(savedUser)||demo);
$('reveal').onclick=()=>showPassword(password.type==='password');
login.oninput=()=>message();
$('forgot').onclick=()=>{
  credentials();
  message('Demo details restored. Click Log In to open the editor.');
};
const modal=$('modal');
function dialog(title,content){
  $('dialogTitle').textContent=title;
  $('dialogBody').innerHTML=content;
  if(!modal.open)modal.showModal();
}
$('dismiss').onclick=()=>modal.close();
for(const button of document.querySelectorAll('.film')){
  button.onclick=()=>{
    const title=button.querySelector('strong').textContent;
    dialog(title,'<video controls playsinline></video><p hidden>Video unavailable. <a>Open the MP4</a></p>');
    const video=modal.querySelector('video');
    video.setAttribute('aria-label','Sketch Your City · '+title);
    video.poster=button.querySelector('img').src;
    const fallback=video.nextElementSibling;
    fallback.querySelector('a').href=button.dataset.mp4;
    // Defer both formats until the visitor chooses a film.
    const formats=video.canPlayType('video/mp4; codecs="avc1.640028"')?['mp4','webm']:['webm','mp4'];
    for(const format of formats){
      const source=document.createElement('source');
      source.src=button.dataset[format];
      source.type=format==='webm'?'video/webm; codecs="vp9"':'video/mp4';
      if(format===formats[1])source.onerror=()=>{fallback.hidden=false};
      video.append(source);
    }
    modal.addEventListener('close',()=>{
      video.pause();video.replaceChildren();video.load();video.remove();
    },{once:true});
    video.play().catch(error=>{
      if(error.name==='NotSupportedError')fallback.hidden=false;
    });
  };
}
modal.addEventListener('click',e=>{
  if(e.target!==modal)return;
  const b=modal.getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close();
});
$('newAccount').onclick=()=>{
  dialog('Create a demo profile',`
    <p>Choose a name to keep your sketches separate on this browser. All demo profiles use the same prefilled password. Only use a nickname.</p>
    <form id="profileForm" method="dialog">
      <label for="nickname">Username</label>
      <input id="nickname" required maxlength="32" pattern=".*\\S.*" autocomplete="off" placeholder="Your nickname">
      <button type="submit" class="primary">Create account</button>
    </form>`);
  $('nickname').focus();
  $('profileForm').onsubmit=e=>{
    e.preventDefault();
    const name=$('nickname').value.trim();
    if(!name)return;
    credentials(name);modal.close();
    message('Demo profile ready. Log in to start sketching.');
  };
};
function logout(){
  modal.close();stop();
  $('studio').hidden=true;$('login').hidden=false;
  credentials(storage(savedUser)||demo);
  document.title='Sketch Your City';window.scrollTo(0,0);
}
login.addEventListener('submit',async e=>{
  e.preventDefault();
  const name=user.value.trim();
  if(!name||password.value!==pass){
    message('Use a nickname and the demo password. “Forgot password?” restores both.',true);
    return;
  }
  try{
    if($('remember').checked)localStorage.setItem(savedUser,name);
    else localStorage.removeItem(savedUser);
  }catch{ /* The editor also works with browser storage blocked. */ }
  showPassword(false);
  $('account').textContent=Array.from(name)[0].toUpperCase();
  $('login').hidden=true;$('studio').hidden=false;
  window.scrollTo(0,0);
  document.title='Sketch Your City · 3D Sketch Editor';
  $('account').onclick=()=>{
    dialog('Your workspace',`
      <h3 id="displayName"></h3><p>This is a local course demo. Sample edits stay in this browser under your nickname. Export imported models before logging out.</p>
      <button class="secondary" id="logOut">${icon('exit')}Log out</button>`);
    $('displayName').textContent=name;
    $('logOut').onclick=logout;
  };
  await start(name,dialog);
});
