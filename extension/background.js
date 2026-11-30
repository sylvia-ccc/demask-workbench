/* 脱敏工作台 · 浏览器扩展后台
   引擎和词库与网页版是同一份代码（构建时复制进来）。还原对照只存在本机 chrome.storage.local。
   隐私设计：
   - 不申请任何网站的常驻权限；只在用户按快捷键 / 点右键菜单时，借 activeTab 临时访问当前页
   - 还原后的真实内容只显示在扩展自己的窗口里，绝不写回 AI 网页（网页脚本读得到页面里的一切） */
importScripts('lexicon.js', 'engine.js');

const STORE_KEY = 'demask.store';
let cache = {};
let saveTimer = null;
const ready = chrome.storage.local.get([STORE_KEY, 'demask.opts']).then(r => {
  cache = r[STORE_KEY] || {};
  opts = Object.assign({}, r['demask.opts'] || {});
});
let opts = {};
const store = {
  getItem: k => (Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : null),
  setItem: (k, v) => {
    cache[k] = String(v);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => chrome.storage.local.set({ [STORE_KEY]: cache }), 150);
  },
  removeItem: k => { delete cache[k]; chrome.storage.local.set({ [STORE_KEY]: cache }); }
};
let eng = null;
async function getEng() {
  await ready;
  if (!eng) eng = DemaskEngine.createEngine(store);
  return eng;
}
function flushNow() {
  clearTimeout(saveTimer);
  if (eng && eng.flushSave) eng.flushSave();
  return chrome.storage.local.set({ [STORE_KEY]: cache });
}

async function doMask(text) {
  const e = await getEng();
  const r = e.mask(String(text || ''), opts);
  await flushNow();
  const kinds = {};
  for (const x of r.entities) kinds[x.type] = (kinds[x.type] || 0) + 1;
  return { masked: r.masked, n: r.entities.length, kinds, residual: (r.residual || []).length, suggestions: (r.suggestions || []).slice(0, 20).map(s => s.alias || s.text || s) };
}
async function doRestore(text) {
  const e = await getEng();
  const out = e.restore(String(text || ''));
  const st = e.lastRestoreStats ? e.lastRestoreStats() : {};
  const can = e.projectsCanRestore ? e.projectsCanRestore(String(text || '')) : [];
  return { restored: out, estimated: (st && st.estimated) || 0, unchanged: out === text, others: can.filter(p => !p.current).slice(0, 3) };
}

// ---- 注入到页面里的两个小函数：只读写当前输入框，不碰别的 ----
function pageGrab() {
  const el = document.activeElement;
  if (!el) return null;
  if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(?:text|search|)$/i.test(el.type || ''))) return { kind: 'field', text: el.value };
  if (el.isContentEditable) return { kind: 'rich', text: el.innerText };
  return null;
}
function pagePut(text, note) {
  const el = document.activeElement;
  const toast = msg => {
    const d = document.createElement('div');
    d.textContent = msg;
    d.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:28px;transform:translateX(-50%);background:#1d2733;color:#fff;padding:8px 14px;border-radius:8px;font:13px/1.5 -apple-system,"PingFang SC",sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)';
    document.body.appendChild(d); setTimeout(() => d.remove(), 2600);
  };
  if (!el) return false;
  const norm = t => String(t || '').replace(/\s+/g, '');
  const probe = norm(text).slice(0, 24);
  if (el.tagName === 'INPUT' && !/^(?:text|search|)$/i.test(el.type || '')) { toast('这个输入框不支持（密码、邮箱等）'); return false; }
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } else if (el.isContentEditable) {
    el.focus();
    document.execCommand('selectAll', false, null);
    // 先试"粘贴"事件（ProseMirror / Lexical / Slate 都按粘贴处理换行），不行再插入文字
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    if (norm(el.innerText).indexOf(probe) < 0) {
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, text);
    }
  } else return false;
  // 回读校验：编辑器拦了粘贴又没插入时，不能报"已脱敏"
  const now = (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') ? el.value : el.innerText;
  if (norm(now).indexOf(probe) < 0) { toast('这个输入框没能自动替换，请打开扩展窗口复制脱敏结果后手动粘贴'); return false; }
  if (note) toast(note);
  return true;
}
function pageSelection() {
  const s = window.getSelection();
  return s ? s.toString() : '';
}
function pageToast(msg) {
  const d = document.createElement('div');
  d.textContent = msg;
  d.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:28px;transform:translateX(-50%);background:#8a2a1d;color:#fff;padding:8px 14px;border-radius:8px;font:13px/1.5 -apple-system,"PingFang SC",sans-serif';
  document.body.appendChild(d); setTimeout(() => d.remove(), 3200);
}

async function run(tabId, func, args) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args: args || [] });
  return r && r.result;
}

async function maskActiveInput(tab) {
  if (!tab || !tab.id) return;
  let got;
  try { got = await run(tab.id, pageGrab); } catch (e) { return; }   // chrome:// 等页面无法注入
  if (!got || !got.text || !got.text.trim()) { await run(tab.id, pageToast, ['先点进输入框，再按快捷键']); return; }
  const r = await doMask(got.text);
  if (r.masked === got.text) { await run(tab.id, pageToast, ['没有发现需要脱敏的内容']); return; }
  await run(tab.id, pagePut, [r.masked, '已脱敏 ' + r.n + ' 处' + (r.residual ? '，' + r.residual + ' 处残留提示请看一眼' : '')]);
}

async function restoreSelection(tab, selText) {
  if (!tab || !tab.id) return;
  let text = '';
  try { text = await run(tab.id, pageSelection); } catch (e) { text = selText || ''; }
  text = text || selText || '';
  if (!text.trim()) { try { await run(tab.id, pageToast, ['先选中 AI 的回答，再还原']); } catch (e) {} return; }
  const r = await doRestore(text);
  // 结果放进扩展自己的窗口：网页脚本读不到
  const rid = 'demask.result.' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  await chrome.storage.session.set({ [rid]: { text: r.restored, estimated: r.estimated, unchanged: r.unchanged, others: r.others, at: Date.now() } });
  await chrome.windows.create({ url: 'result.html#' + rid, type: 'popup', width: 720, height: 640 });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'demask-restore', title: '还原选中内容（在单独窗口显示）', contexts: ['selection'] });
  chrome.contextMenus.create({ id: 'demask-mask', title: '把这个输入框的内容脱敏', contexts: ['editable'] });
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'demask-restore') restoreSelection(tab, info.selectionText);
  if (info.menuItemId === 'demask-mask') maskActiveInput(tab);
});
chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === 'mask-input') maskActiveInput(tab);
  if (cmd === 'restore-selection') restoreSelection(tab);
});

// ---- 弹窗与结果窗口的消息 ----
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  (async () => {
    const e = await getEng();
    switch (msg && msg.cmd) {
      case 'mask': return doMask(msg.text);
      case 'restore': return doRestore(msg.text);
      case 'insert': {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!tab) return { ok: false };
        try { return { ok: !!(await run(tab.id, pagePut, [msg.text, '已插入脱敏后的内容'])) }; } catch (err) { return { ok: false, err: String(err && err.message || err) }; }
      }
      case 'state': return { projects: e.listProjects(), current: e.currentProject(), opts, policy: e.getPolicy ? e.getPolicy() : null, presets: Object.keys(DemaskEngine.PRESETS).map(k => ({ k, label: DemaskEngine.PRESETS[k].label })), dictN: ((e.getDict().ORG || []).length + (e.getDict().PERSON || []).length) };
      case 'newProject': e.newProject(msg.name); await flushNow(); return { ok: true };
      case 'switchProject': e.switchProject(msg.id); await flushNow(); return { ok: true };
      case 'addNames': {
        let n = 0;
        for (const line of String(msg.text || '').split(/\r?\n/)) {
          const t = line.trim(); if (!t) continue;
          const m = /^(人|人名)\s*[:：]\s*(.+)$/.exec(t);
          try { if (m) e.addWord('PERSON', m[2].trim()); else e.addWord('ORG', t); n++; } catch (err) {}
        }
        await flushNow();
        return { n };
      }
      case 'preset': {
        const r = DemaskEngine.applyPreset(e, msg.key);
        opts = Object.assign({}, opts, r.opts);
        await chrome.storage.local.set({ 'demask.opts': opts });
        await flushNow();
        return { rules: r.rules };
      }
      case 'setOpt': {
        opts[msg.k] = !!msg.v;
        await chrome.storage.local.set({ 'demask.opts': opts });
        return { ok: true };
      }
      case 'exportVault': return { json: e.exportVault() };
      case 'importPack': {
        let pack;
        try { pack = await DemaskEngine.parseRulePack(String(msg.text || ''), msg.pass || ''); }
        catch (err) { return { err: err.message, needPass: !!err.needPass }; }
        const n = DemaskEngine.applyRulePack(e, pack);
        await flushNow();
        return { n, name: pack.name };
      }
      default: return { err: 'unknown' };
    }
  })().then(reply, err => reply({ err: String(err && err.message || err) }));
  return true;
});
