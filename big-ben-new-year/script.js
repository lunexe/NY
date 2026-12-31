'use strict';

// Всё поздравление и период показа редактируются здесь.
const CONFIG = Object.freeze({
  year: 2027,
  celebrationDays: 1, // 7 — показывать открытку с 1 по 7 января включительно.
  title: 'С Новым 2027 годом!',
  message: 'Пусть новый год принесёт тепло, удачу и добрые новости!',
  fireworksSeconds: 30,
  bellVolume: 0.22, // громкость боя; тихое тиканье настраивается отдельно
  // Добавьте разрешённые для публикации музыкальные файлы в assets/audio/,
  // затем перечислите их здесь. Пустой список скрывает кнопку музыки.
  playlist: [
    { src: './assets/audio/new-year.mp3', title: 'Новогодняя музыка' }
  ]
});

const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const preview = query.get('preview') === 'newyear';
const rawCountdown = query.get('countdown');
const testSeconds = rawCountdown !== null && /^\d+$/.test(rawCountdown)
  ? Math.min(86400, Math.max(1, Number(rawCountdown))) : null;
const virtualAnchor = Date.now();
let lastState = null;
let greetingClosed = false;
let timerId = null;
let suppressTransitionSound = false;
let lastTickSecond = null;
let tickVoice = null;

function startOfYear() {
  return new Date(CONFIG.year, 0, 1).getTime();
}
function endOfCelebration() {
  return new Date(CONFIG.year, 0, 1 + CONFIG.celebrationDays).getTime();
}
function nowMs() {
  if (preview || testSeconds !== null) {
    return startOfYear() + (preview ? 1000 : -testSeconds * 1000) + (Date.now() - virtualAnchor);
  }
  return Date.now();
}
function clockParts(ms) {
  const d = new Date(ms);
  return [d.getHours(), d.getMinutes(), d.getSeconds()];
}
const pad = n => String(n).padStart(2, '0');

function makeSVG(tag, attrs, parent) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
  parent.append(element);
  return element;
}
function makeDial() {
  const roman = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  for (let i = 0; i < 60; i++) {
    const a = i * Math.PI / 30;
    const r = i % 5 === 0 ? 43 : 46;
    makeSVG('line', {
      x1: 50 + r * Math.sin(a), y1: 50 - r * Math.cos(a),
      x2: 50 + 48 * Math.sin(a), y2: 50 - 48 * Math.cos(a),
      'stroke-width': i % 5 === 0 ? .9 : .4
    }, $('ticks'));
  }
  roman.forEach((value,i) => {
    const a = i * Math.PI / 6;
    const text = makeSVG('text', { x: 50 + 37.5 * Math.sin(a), y: 50 - 37.5 * Math.cos(a) }, $('numerals'));
    text.textContent = value;
  });
}
function setHand(id, angle) { $(id).setAttribute('transform', 'rotate(' + angle + ' 50 50)'); }
function updateHands(parts) {
  const [h,m,s] = parts;
  setHand('hour-hand', (h % 12) * 30 + m / 2 + s / 120);
  setHand('minute-hand', m * 6 + s / 10);
  setHand('second-hand', s * 6);
}

function showGreeting() {
  $('greeting').hidden = greetingClosed;
  $('open-greeting').hidden = !greetingClosed;
}
function render() {
  const now = nowMs();
  const target = startOfYear();
  const state = now < target ? 'before' : now < endOfCelebration() ? 'newyear' : 'after';
  const parts = clockParts(now);
  updateHands(parts);
  $('digital').textContent = parts.map(pad).join(':');
  $('digital').dateTime = parts.map(pad).join(':');
  const remaining = Math.max(0, Math.ceil((target - now) / 1000));
  const days = Math.floor(remaining / 86400);
  $('days-unit').hidden = days === 0;
  $('days').textContent = pad(days);
  $('hours').textContent = pad(Math.floor(remaining % 86400 / 3600));
  $('minutes').textContent = pad(Math.floor(remaining % 3600 / 60));
  $('seconds').textContent = pad(remaining % 60);
  const finalMinute = state === 'before' && remaining > 0 && remaining <= 60;
  document.body.classList.toggle('final-minute', finalMinute);
  $('countdown').hidden = finalMinute;
  $('final-countdown').hidden = !finalMinute;
  $('timer-title').textContent = state === 'before' ? 'ДО НОВОГО ГОДА' : 'НОВЫЙ ГОД НАСТУПИЛ!';
  if (finalMinute) {
    $('final-seconds').textContent = pad(remaining);
    $('final-progress').style.width = (remaining / 60 * 100) + '%';
    if (remaining !== lastTickSecond) {
      lastTickSecond = remaining;
      playTickSound(remaining);
    }
  } else {
    lastTickSecond = null;
    stopTick();
  }
  if (state !== lastState) {
    document.body.classList.toggle('celebrating', state === 'newyear');
    $('event-date').textContent = state === 'before' ? '31 ДЕКАБРЯ 2026' : '1 ЯНВАРЯ 2027';
    $('intro-copy').textContent = state === 'before' ? 'Тиканье часов, мягкий снег и последние мгновения уходящего года.' : 'Первые мгновения нового года. Пусть они будут добрыми.';
    if (state === 'newyear') {
      greetingClosed = false;
      showGreeting();
      celebrate();
      // Не играем задним числом при открытии страницы после полуночи.
      if (lastState === 'before' && !suppressTransitionSound && !document.hidden && now - target < 2000) ringBells();
    } else {
      greetingClosed = false;
      $('greeting').hidden = $('open-greeting').hidden = true;
      stopCelebration();
    }
    lastState = state;
  }
  suppressTransitionSound = false;
}
function tick() {
  clearTimeout(timerId);
  render();
  if (!document.hidden) {
    // Расчёт времени с нуля на каждом тике — не накапливаем дрейф.
    timerId = setTimeout(tick, Math.max(20, 1000 - (nowMs() % 1000) + 8));
  }
}
// Добровольно включаемый синтез тихого тиканья и 12 ударов.
// Без внешних записей и без копирования мелодии Westminster Quarters.
let audio = null;
let soundEnabled = true; // при каждом открытии куранты включены по умолчанию
let voices = [];
function stopBells() {
  for (const osc of voices) { try { osc.stop(); } catch (_) {} }
  voices = [];
  restoreMusicVolume();
}
function bell(at, frequency, volume, duration = 1.65) {
  if (!audio || !soundEnabled) return;
  for (const [multiple, amplitude, decay] of [[1,1,1],[2.01,.22,.85],[2.76,.13,.53],[4.07,.065,.37]]) {
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = 'sine'; osc.frequency.value = frequency * multiple;
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, volume * amplitude), at + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration * decay);
    osc.connect(gain); gain.connect(audio.destination);
    voices.push(osc);
    osc.onended = () => { voices = voices.filter(v => v !== osc); osc.disconnect(); gain.disconnect(); };
    osc.start(at); osc.stop(at + duration);
  }
}
function stopTick() {
  if (tickVoice) {
    try { tickVoice.stop(); } catch (_) {}
    tickVoice = null;
  }
}
function playTickSound(second) {
  if (!soundEnabled || !audio || audio.state !== 'running' || document.hidden) return;
  stopTick();
  const start = audio.currentTime + .008;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(second % 2 ? 850 : 1120, start);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.exponentialRampToValueAtTime(.038, start + .002);
  gain.gain.exponentialRampToValueAtTime(.0001, start + .048);
  osc.connect(gain); gain.connect(audio.destination);
  tickVoice = osc;
  osc.onended = () => { if (tickVoice === osc) tickVoice = null; osc.disconnect(); gain.disconnect(); };
  osc.start(start); osc.stop(start + .052);
  if (player && musicPlaying) duckMusicVolume(1500);
}
function ringBells() {
  if (!soundEnabled || !audio || audio.state !== 'running') return;
  stopTick(); stopBells();
  // Первый удар практически в момент полуночи; ещё 11 равномерных ударов.
  const start = audio.currentTime + .025;
  duckMusicVolume(15500);
  for (let i=0; i<12; i++) bell(start + i * 1.08, 196, CONFIG.bellVolume, 2.5);
}
function updateSoundButton() {
  $('sound').setAttribute('aria-pressed', String(soundEnabled));
  $('sound').setAttribute('aria-label', soundEnabled ? 'Выключить звук курантов' : 'Включить звук курантов');
  $('sound').title = !soundEnabled ? 'Куранты выключены' : audio?.state === 'running'
    ? 'Куранты включены' : 'Куранты включены; коснитесь страницы, чтобы разрешить звук';
  $('sound-label').textContent = soundEnabled ? 'Куранты вкл.' : 'Куранты выкл.';
}
async function ensureAudioReady() {
  if (!soundEnabled) return false;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('Web Audio unavailable');
    if (!audio) {
      audio = new Context();
      audio.addEventListener('statechange', updateSoundButton);
    }
    if (audio.state !== 'running') await audio.resume();
    updateSoundButton();
    return soundEnabled && audio.state === 'running';
  } catch (_) {
    updateSoundButton();
    return false;
  }
}
function toggleSound() {
  soundEnabled = !soundEnabled;
  if (!soundEnabled) { stopTick(); stopBells(); }
  else ensureAudioReady();
  updateSoundButton();
}
// Не обходим политику autoplay: если браузер удерживает AudioContext,
// первый реальный клик/касание или нажатие клавиши разблокирует его.
function unlockOnGesture() {
  if (soundEnabled && (!audio || audio.state !== 'running')) ensureAudioReady();
}

// Независимый локальный музыкальный плейлист. Автозапуска нет.
const tracks = CONFIG.playlist.filter(item => item && typeof item.src === 'string' && item.src.startsWith('./assets/audio/'));
let player = null;
let trackIndex = 0;
let musicPlaying = false;
let duckTimer = null;
const musicBaseVolume = .65;
function updateMusicButton() {
  $('music-toggle').setAttribute('aria-pressed', String(musicPlaying));
  $('music-toggle').setAttribute('aria-label', musicPlaying ? 'Выключить музыку' : 'Включить музыку');
  $('music-toggle').title = tracks[trackIndex]?.title || 'Музыка';
  $('music-label').textContent = musicPlaying ? 'Музыка вкл.' : 'Музыка';
  $('music-toggle').firstElementChild.textContent = musicPlaying ? '❚❚' : '▶';
}
function restoreMusicVolume() {
  clearTimeout(duckTimer); duckTimer = null;
  if (player) player.volume = musicBaseVolume;
}
function duckMusicVolume(ms) {
  restoreMusicVolume();
  if (!player || !musicPlaying) return;
  player.volume = .18 * musicBaseVolume;
  duckTimer = setTimeout(restoreMusicVolume, ms);
}
async function playCurrent() {
  if (!player || tracks.length === 0) return;
  if (!player.getAttribute('src')) player.src=tracks[trackIndex].src;
  try {
    await player.play();
    musicPlaying=true;
    if (voices.length) duckMusicVolume(15000);
  } catch (_) {
    musicPlaying=false;
    // Отсутствующий файл или запрет браузера: не ломаем часы и открытку.
    $('music-toggle').title='Музыка недоступна: проверьте файл';
  }
  updateMusicButton();
}
function changeTrack() {
  if (!player || tracks.length < 2) return;
  const wasPlaying=musicPlaying;
  player.pause();
  trackIndex=(trackIndex+1)%tracks.length;
  player.src=tracks[trackIndex].src;
  if (wasPlaying) playCurrent();
  else updateMusicButton();
}
function initMusic() {
  if (!tracks.length) return;
  player=new Audio();
  player.preload='none';
  player.volume=musicBaseVolume;
  $('music-controls').hidden=false;
  $('music-next').hidden=tracks.length<2;
  $('music-toggle').addEventListener('click',()=>{
    if (musicPlaying){player.pause();musicPlaying=false;restoreMusicVolume();updateMusicButton();}
    else playCurrent();
  });
  $('music-next').addEventListener('click',changeTrack);
  player.addEventListener('ended',()=>{
    if(!musicPlaying)return;
    if(tracks.length===1){player.currentTime=0;playCurrent();}
    else changeTrack();
  });
  player.addEventListener('error',()=>{musicPlaying=false;updateMusicButton();$('music-toggle').title='Музыка недоступна: проверьте файл';});
  updateMusicButton();
}

// Canvas: ограничиваем плотность пикселей и число частиц, за пределами
// видимой вкладки не отрисовываем анимацию.
const snowCanvas = $('snow'), fireCanvas = $('fireworks');
const snowCtx = snowCanvas.getContext('2d'), fireCtx = fireCanvas.getContext('2d');
const palette = ['#f5d58b','#fff7db','#bc6676','#88b39a','#e9b46b'];
let width = 0, height = 0, snowflakes = [], sparks = [], rockets = [];
let raf = 0, previousFrame = 0, fireUntil = 0, launchAt = 0;
const random = (a,b) => a + Math.random() * (b-a);
function resizeEffects() {
  width = innerWidth; height = innerHeight;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  for (const [canvas,ctx] of [[snowCanvas,snowCtx],[fireCanvas,fireCtx]]) {
    if (!ctx) continue;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
  }
  snowflakes = Array.from({length: Math.min(120, Math.max(30, Math.round(width*height/14000)))}, () => ({
    x:random(0,width), y:random(0,height), r:random(.6,2.1), v:random(9,30), phase:random(0,Math.PI*2), opacity:random(.18,.65)
  }));
}
function launch() {
  rockets.push({x:random(width*.13,width*.87), y:height+10, targetY:random(height*.12,height*.52),
    speed:random(310,420), color:palette[Math.floor(Math.random()*palette.length)]});
}
function burst(x,y,color) {
  const count = width < 600 ? 28 : 45;
  for (let i=0; i<count; i++) {
    const angle = random(0, Math.PI*2), velocity = random(24,128);
    sparks.push({x,y,vx:Math.cos(angle)*velocity,vy:Math.sin(angle)*velocity,
      life:random(.8,2.25), age:0, color:Math.random()<.2?'#fff5ce':color, r:random(.9,2)});
  }
  if (sparks.length > 420) sparks.splice(0,sparks.length-420);
}
function celebrate() {
  if (reducedMotion.matches || !fireCtx) return;
  fireUntil = performance.now() + CONFIG.fireworksSeconds * 1000;
  launchAt = 0;
  startEffects();
}
function stopCelebration() {
  fireUntil = 0; rockets = []; sparks = [];
  if (fireCtx) fireCtx.clearRect(0,0,width,height);
}
function drawEffects(t) {
  raf = 0;
  if (document.hidden || reducedMotion.matches) return;
  const dt = Math.min(.05, (t-(previousFrame || t))/1000);
  previousFrame = t;
  if (snowCtx) {
    snowCtx.clearRect(0,0,width,height);
    for (const f of snowflakes) {
      f.y += f.v * dt; f.x += Math.sin(t*.00065 + f.phase) * 8 * dt;
      if (f.y > height + 3) { f.y = -4; f.x = random(0,width); }
      if (f.x < -5) f.x = width+5; else if (f.x > width+5) f.x = -5;
      snowCtx.globalAlpha = f.opacity; snowCtx.fillStyle = '#fff6db';
      snowCtx.beginPath(); snowCtx.arc(f.x,f.y,f.r,0,Math.PI*2); snowCtx.fill();
    }
    snowCtx.globalAlpha = 1;
  }
  if (fireCtx) {
    fireCtx.clearRect(0,0,width,height);
    if (t < fireUntil && t > launchAt) { launch(); launchAt = t + random(380,900); }
    for (let i=rockets.length-1;i>=0;i--) {
      const r=rockets[i]; r.y -= r.speed*dt;
      if (r.y <= r.targetY) { burst(r.x,r.y,r.color); rockets.splice(i,1); continue; }
      fireCtx.strokeStyle=r.color; fireCtx.lineWidth=1.6; fireCtx.globalAlpha=.7;
      fireCtx.beginPath(); fireCtx.moveTo(r.x,r.y); fireCtx.lineTo(r.x,r.y+12); fireCtx.stroke();
    }
    for (let i=sparks.length-1;i>=0;i--) {
      const p=sparks[i]; p.age+=dt;
      if (p.age>=p.life) { sparks.splice(i,1); continue; }
      p.x+=p.vx*dt; p.y+=p.vy*dt; p.vy+=30*dt; p.vx*=Math.pow(.82,dt);
      fireCtx.globalAlpha = Math.pow(1-p.age/p.life,1.3); fireCtx.fillStyle=p.color;
      fireCtx.beginPath(); fireCtx.arc(p.x,p.y,p.r,0,Math.PI*2); fireCtx.fill();
    }
    fireCtx.globalAlpha=1;
  }
  startEffects();
}
function startEffects() {
  if (raf || document.hidden || reducedMotion.matches || (!snowCtx && !fireCtx)) return;
  raf = requestAnimationFrame(drawEffects);
}
function pauseEffects() {
  cancelAnimationFrame(raf); raf=0; previousFrame=0;
}

// Необязательные изображения: если файл отсутствует или битый,
// SVG и CSS уже отображают всю сцену.
function optionalImage(path, onLoad) {
  const img = new Image();
  img.onload = () => onLoad(img);
  img.onerror = () => {}; // штатный путь без ассета
  img.src = path;
}
optionalImage('./assets/big-ben-tower.png', img => {
  $('tower-image').src = img.src; $('tower-image').hidden = false; $('tower-fallback').hidden = true;
});
optionalImage('./assets/tartan-bg.png', () => document.querySelector('.tartan').classList.add('has-image'));
optionalImage('./assets/greeting-frame.png', () => $('greeting').classList.add('has-image'));
function showHero(id, wrapper, img) {
  $(id).src=img.src;
  $(id).hidden=false;
  $(wrapper).hidden=false;
  $('greeting-characters').hidden=false;
}
optionalImage('./assets/heroes-couple.png', img => {
  showHero('hero-couple','hero-couple-wrap',img);
  $('scene-couple').src=img.src; $('scene-couple').hidden=false; $('scene-couple-wrap').hidden=false; $('scene-characters').hidden=false;
});
optionalImage('./assets/heroes-group.png', img => {
  showHero('hero-group','hero-family-wrap',img);
  $('scene-group').src=img.src; $('scene-group').hidden=false; $('scene-family-wrap').hidden=false; $('scene-characters').hidden=false;
});
optionalImage('./assets/hero-child.png', img => {
  $('hero-child').src=img.src; $('hero-child').hidden=false;
  $('scene-child').src=img.src; $('scene-child').hidden=false;
});

// Debug-режим: прямое изменение переменных, рабочее копирование даже file://.
function initDebug() {
  if (query.get('debug') !== '1') return;
  $('debug-panel').hidden = false;
  const params = [
    ['--dial-top', 'Верх', 0, 100, .01, '%'],
    ['--dial-left', 'Слева', 0, 100, .01, '%'],
    ['--dial-size', 'Диаметр', 5, 95, .01, '%'],
    ['--numerals-scale', 'Цифры', .5, 1.8, .01, '']
  ];
  const root = document.documentElement;
  const values = {};
  for (const [prop,label,min,max,step,unit] of params) {
    const input = document.createElement('input'), output = document.createElement('output');
    const row = document.createElement('label');
    input.type='range'; input.min=min; input.max=max; input.step=step; input.id=prop.slice(2);
    input.value=parseFloat(getComputedStyle(root).getPropertyValue(prop));
    row.htmlFor=input.id; row.append(label,output);
    const update=() => {
      values[prop]=input.value+unit; root.style.setProperty(prop,values[prop]); output.textContent=values[prop];
    };
    input.addEventListener('input',update); $('debug-sliders').append(row,input); update();
  }
  $('copy-css').addEventListener('click', async () => {
    const value = Object.entries(values).map(([k,v])=>k+': '+v+';').join('\n');
    const field = $('css-output'); field.hidden=false; field.value=value; field.select();
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
      else if (!document.execCommand('copy')) throw new Error('clipboard');
      $('copy-status').textContent='Скопировано';
    } catch (_) { $('copy-status').textContent='Выделите и скопируйте значения вручную'; }
  });
  $('debug-close').addEventListener('click',()=>$('debug-panel').hidden=true);
}

$('greeting-title').textContent=CONFIG.title;
$('greeting-copy').textContent=CONFIG.message;
$('preview-badge').hidden=!(preview || testSeconds!==null);
$('sound').addEventListener('click',toggleSound);
document.addEventListener('click',unlockOnGesture,{capture:true});
document.addEventListener('pointerdown',unlockOnGesture,{capture:true,passive:true});
document.addEventListener('keydown',unlockOnGesture,{capture:true});
$('close-greeting').addEventListener('click',()=>{greetingClosed=true;showGreeting();$('open-greeting').focus();});
$('open-greeting').addEventListener('click',()=>{greetingClosed=false;showGreeting();$('close-greeting').focus();});
$('replay').addEventListener('click',async()=>{celebrate();if(await ensureAudioReady())ringBells();});
addEventListener('resize',resizeEffects,{passive:true});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){clearTimeout(timerId);pauseEffects();stopTick();stopBells();}
  else {suppressTransitionSound=true;tick();startEffects();}
});
addEventListener('pageshow', () => { suppressTransitionSound=true; tick(); startEffects(); });
const motionChanged=()=>{if(reducedMotion.matches){pauseEffects();stopCelebration();}else{resizeEffects();startEffects();}};
if(reducedMotion.addEventListener) reducedMotion.addEventListener('change',motionChanged);
else if(reducedMotion.addListener) reducedMotion.addListener(motionChanged);
makeDial();
resizeEffects();
initDebug();
initMusic();
updateSoundButton();
ensureAudioReady();
tick();
startEffects();
