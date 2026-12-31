/* ================= 在线测试 & 参考素材上传 ================= */
const REF_MAX_COUNT = 10;
const REF_MAX_SINGLE = 40 * 1024 * 1024;
const REF_MAX_TOTAL = 100 * 1024 * 1024;
const REF_STATE = { img: [], vid: [] };
let refSeq = 0;

function detectRefKind(file, forcedKind){
  if (forcedKind) return forcedKind;
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic|heif|avif)$/.test(name)) return 'image';
  if (mime.startsWith('video/') || /\.(mp4|mov|webm|3gp)$/.test(name)) return 'video';
  if (mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/.test(name)) return 'audio';
  return null;
}

function addRefs(target, fileList, forcedKind){
  const list = REF_STATE[target];
  if (!list || !fileList || !fileList.length) return;
  let totalBytes = list.reduce((s, it) => s + (it.file ? it.file.size : 0), 0);
  let added = 0;
  for (const file of Array.from(fileList)) {
    const kind = detectRefKind(file, forcedKind);
    if (!kind || (target === 'img' && kind !== 'image')) {
      toast(`不支持的素材格式：${file.name}`, 'warn');
      continue;
    }
    if (list.length >= REF_MAX_COUNT) {
      toast(`参考素材最多 ${REF_MAX_COUNT} 个`, 'warn');
      break;
    }
    if (file.size > REF_MAX_SINGLE) {
      toast(`${file.name} 超过单个 40 MiB 限制`, 'warn');
      continue;
    }
    if (totalBytes + file.size > REF_MAX_TOTAL) {
      toast('参考素材总大小超过 100 MiB 限制', 'warn');
      break;
    }
    totalBytes += file.size;
    const url = (kind === 'image' || kind === 'video') ? URL.createObjectURL(file) : '';
    list.push({ id: ++refSeq, kind, file, url });
    added++;
  }
  if (added) renderRefs(target);
}

function removeRef(target, id){
  const list = REF_STATE[target];
  if (!list) return;
  const idx = list.findIndex(x => x.id === id);
  if (idx >= 0) {
    if (list[idx].url) URL.revokeObjectURL(list[idx].url);
    list.splice(idx, 1);
    renderRefs(target);
  }
}

function clearRefs(target){
  const list = REF_STATE[target];
  if (!list) return;
  list.forEach(x => { if (x.url) URL.revokeObjectURL(x.url); });
  list.length = 0;
  renderRefs(target);
}

function insertRefTag(target, tag){
  const el = $(target === 'img' ? 'imgPrompt' : 'vidPrompt');
  if (!el) return;
  const start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
  const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
  const before = el.value.slice(0, start);
  const after = el.value.slice(end);
  const padL = before && !/\s$/.test(before) ? ' ' : '';
  const padR = after && !/^\s/.test(after) ? ' ' : ' ';
  const chunk = padL + tag + padR;
  el.value = before + chunk + after;
  el.focus();
  const pos = before.length + chunk.length;
  if (el.setSelectionRange) el.setSelectionRange(pos, pos);
}

function renderRefs(target){
  const list = REF_STATE[target] || [];
  const box = $(target + 'RefList');
  const clearBtn = $(target + 'RefClear');
  if (clearBtn) clearBtn.style.display = list.length ? '' : 'none';
  if (!box) return;
  const counters = { image: 0, video: 0, audio: 0 };
  const tagPrefix = { image: '@Image', video: '@Video', audio: '@Audio' };
  const tagClass = { image: '', video: ' is-vid', audio: ' is-aud' };
  box.innerHTML = list.map(it => {
    counters[it.kind] = (counters[it.kind] || 0) + 1;
    const tag = tagPrefix[it.kind] + counters[it.kind];
    let thumb = '🎵';
    if (it.kind === 'image' && it.url) thumb = `<img src="${esc(it.url)}" alt="">`;
    else if (it.kind === 'video' && it.url) thumb = `<video src="${esc(it.url)}" muted preload="metadata"></video>`;
    return `<div class="ref-chip">
      <div class="ref-thumb">${thumb}</div>
      <div class="ref-info">
        <div class="ref-top">
          <button type="button" class="ref-tag${tagClass[it.kind]}" title="点击插入提示词" onclick="insertRefTag('${target}','${tag}')">${tag}</button>
          <span class="ref-size">${fmtBytes(it.file.size)}</span>
        </div>
        <div class="ref-name" title="${esc(it.file.name)}">${esc(it.file.name)}</div>
      </div>
      <button type="button" class="ref-del" title="移除" onclick="removeRef('${target}',${it.id})">&times;</button>
    </div>`;
  }).join('');
}

function fileToDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`读取文件失败：${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function encodeRefs(target){
  const list = REF_STATE[target] || [];
  const images = [], videos = [], audios = [];
  for (const it of list) {
    const dataUrl = await fileToDataUrl(it.file);
    if (it.kind === 'image') images.push(dataUrl);
    else if (it.kind === 'video') videos.push(dataUrl);
    else if (it.kind === 'audio') audios.push(dataUrl);
  }
  const out = {};
  if (images.length) out.images = images;
  if (videos.length) out.videos = videos;
  if (audios.length) out.audios = audios;
  return out;
}

(() => {
  const bindInput = (id, target, kind) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('change', () => {
      if (el.files && el.files.length) addRefs(target, el.files, kind);
      el.value = '';
    });
  };
  bindInput('imgFileImage', 'img', 'image');
  bindInput('vidFileImage', 'vid', 'image');
  bindInput('vidFileVideo', 'vid', 'video');
  bindInput('vidFileAudio', 'vid', 'audio');

  document.querySelectorAll('.ref-box[data-ref-target]').forEach(box => {
    const target = box.dataset.refTarget;
    ['dragenter', 'dragover'].forEach(ev => box.addEventListener(ev, e => {
      e.preventDefault();
      box.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach(ev => box.addEventListener(ev, e => {
      e.preventDefault();
      box.classList.remove('dragover');
    }));
    box.addEventListener('drop', e => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) addRefs(target, files, null);
    });
  });
})();

async function runImage(){
  const btn = $('imgBtn'), box = $('imgRes');
  const prompt = $('imgPrompt').value.trim();
  if (!prompt) return toast('请输入提示词', 'warn');
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>生成中…';
  box.className = 'result show';
  box.innerHTML = REF_STATE.img.length
    ? '<span class="spin"></span>正在编码参考素材并提交图片任务…'
    : '<span class="spin"></span>正在提交图片任务，生成期间会持续查询状态…';
  const t0 = Date.now();
  try{
    const refs = await encodeRefs('img');
    const payload = Object.assign({prompt, size: $('imgSize').value, timeout: 600}, refs);
    let r = await api('/v1/images/tasks', {method:'POST', body: JSON.stringify(payload)});
    const taskId = r.id;
    const deadline = Date.now() + 15 * 60 * 1000;
    let failures = 0;
    while (r.status !== 'completed') {
      if (Date.now() >= deadline) throw new Error('等待超过 15 分钟，请在任务记录查看结果，勿重复提交');
      if (r.status === 'failed') throw new Error(r.error || '图片生成失败');
      box.textContent = `任务 ${taskId} · ${r.status} · 已等待 ${Math.floor((Date.now()-t0)/1000)} 秒`;
      await new Promise(resolve => setTimeout(resolve, 3000));
      try {
        r = await api('/v1/images/tasks/' + encodeURIComponent(taskId));
        failures = 0;
      } catch (e) {
        if (++failures >= 6) throw new Error('状态查询暂时失败，请在任务记录查看结果，勿重复提交');
      }
    }
    const it = r.data[0];
    box.innerHTML = `<b style="color:var(--ok)">✓ 生成成功</b>
      <span class="mono" style="color:var(--muted);margin-left:10px">${((Date.now()-t0)/1000).toFixed(1)}s · ${fmtBytes(it.bytes)}</span>
      <img src="${esc(it.url)}" alt="">
      <pre class="out">${esc(JSON.stringify(r, null, 2))}</pre>`;
    loadMedia();
  }catch(e){
    box.innerHTML = `<b style="color:var(--bad)">✗ 生成失败</b><pre class="out">${esc(e.message)}</pre>`;
  }finally{ btn.disabled = false; btn.textContent = '开始生成图片'; }
}

async function runVideo(){
  const btn = $('vidBtn'), box = $('vidRes');
  const prompt = $('vidPrompt').value.trim();
  if (!prompt) return toast('请输入提示词', 'warn');
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>生成中…';
  box.className = 'result show';
  box.innerHTML = REF_STATE.vid.length
    ? '<span class="spin"></span>正在编码参考素材并创建视频任务…'
    : '<span class="spin"></span>正在创建视频任务…';
  const t0 = Date.now();
  try{
    const refs = await encodeRefs('vid');
    const size = $('vidSize').value;
    const payload = Object.assign({
      prompt,
      duration: parseInt($('vidDur').value) || 5,
      size,
      aspect_ratio: size
    }, refs);
    const mode = $('vidMode') ? $('vidMode').value : '';
    if (mode) payload.video_mode = mode;
    const t = await api('/v1/videos', {method:'POST', body: JSON.stringify(payload)});
    const tick = async () => {
      const s = await api('/v1/videos/' + t.id);
      const el = ((Date.now()-t0)/1000).toFixed(0);
      if (s.status === 'succeeded' || s.status === 'completed'){
        const vurl = (s.result && s.result.url) || s.url || '';
        const vbytes = (s.result && s.result.bytes) || 0;
        box.innerHTML = `<b style="color:var(--ok)">✓ 生成成功</b>
          <span class="mono" style="color:var(--muted);margin-left:10px">${el}s · ${fmtBytes(vbytes)}</span>
          <video src="${esc(vurl)}" controls playsinline></video>
          <pre class="out">${esc(JSON.stringify(s, null, 2))}</pre>`;
        btn.disabled = false; btn.textContent = '开始生成视频';
        loadMedia(); loadTasks();
      }else if (s.status === 'failed'){
        box.innerHTML = `<b style="color:var(--bad)">✗ 生成失败</b><pre class="out">${esc(s.error||'')}</pre>`;
        btn.disabled = false; btn.textContent = '开始生成视频';
      }else{
        box.innerHTML = `<span class="spin"></span>任务 ${esc(s.status)} · 已等待 ${el}s（视频通常 60–120 秒）…`;
        setTimeout(tick, 4000);
      }
    };
    tick();
  }catch(e){
    box.innerHTML = `<b style="color:var(--bad)">✗ 创建任务失败</b><pre class="out">${esc(e.message)}</pre>`;
    btn.disabled = false; btn.textContent = '开始生成视频';
  }
}
