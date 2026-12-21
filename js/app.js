import {populateIcons} from './icons.js?v=poster1';
import {start,suspend} from './studio.js?v=poster1';
import {mountPoster} from './poster.js?v=poster1';

populateIcons();
const $=id=>document.getElementById(id);
const modal=$('modal');
function dialog(title,content){
  $('dialogTitle').textContent=title;
  $('dialogBody').innerHTML=content;
  if(!modal.open)modal.showModal();
}
$('dismiss').onclick=()=>modal.close();
for(const button of document.querySelectorAll('.shot')){
  button.onclick=()=>{
    const image=button.querySelector('img');
    dialog(button.getAttribute('aria-label'),'<div class="enlargement"><img></div>');
    const full=modal.querySelector('.enlargement img');
    full.src=image.currentSrc||image.src;
    full.alt=image.alt;
    full.onclick=()=>full.classList.toggle('actual-size');
  };
}
for(const button of document.querySelectorAll('.film, .overview-film')){
  button.onclick=()=>{
    const title=button.querySelector('strong').textContent;
    dialog(title,'<video controls playsinline></video><p hidden>Video unavailable. <a>Open the MP4</a></p>');
    const video=modal.querySelector('video');
    video.setAttribute('aria-label','Sketch Your City · '+title);
    video.poster=button.dataset.poster;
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
// Continue using any existing device-local workspace after the login form was retired.
let workspace='sketcher';
try{workspace=localStorage.getItem('syc.profile')||workspace}catch{}
let mounted=false;
function route(){
  const editor=location.hash==='#editor';
  if(modal.open)modal.close();
  if(!editor&&!$('studio').hidden)suspend();
  $('poster').hidden=editor;
  $('studio').hidden=!editor;
  document.title=editor?'Sketch Your City · 3D Sketch Editor':'Sketch Your City';
  window.scrollTo(0,0);
  if(editor){
    start(workspace,dialog);
    $('scene').focus({preventScroll:true});
  }else if(!mounted){
    mountPoster(dialog);mounted=true;
  }else{
    $('openEditor').focus({preventScroll:true});
  }
}
$('overview').onclick=()=>{location.hash='poster'};
window.addEventListener('hashchange',route);
route();
