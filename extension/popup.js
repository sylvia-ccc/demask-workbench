const $ = s => document.querySelector(s);
const send = msg => chrome.runtime.sendMessage(msg);
const LABEL = { ORG: '机构', PERSON: '人名', MONEY: '金额', PHONE: '电话', IDCARD: '证件', BANK: '账户', EMAIL: '邮箱', ADDR: '地址', PROJECT: '项目' };

async function refresh() {
  const s = await send({ cmd: 'state' });
  $('#proj').innerHTML = s.projects.map(p => `<option value="${p.id}"${p.current ? ' selected' : ''}>${esc(p.name)}（${p.entities}）</option>`).join('') || '<option>默认项目</option>';
  $('#preset').innerHTML = s.presets.map(p => `<option value="${p.k}">${esc(p.label)}</option>`).join('');
  const pol = s.policy;
  document.querySelectorAll('[data-k]').forEach(c => {
    const lock = !!(pol && pol.require.indexOf(c.dataset.k) >= 0);
    c.checked = lock || !!(s.opts || {})[c.dataset.k];
    c.disabled = lock;
    c.parentNode.title = lock ? '团队策略要求必须开启' : '';
  });
  const pe = $('#policy');
  if (pol) {
    const L = { mask_org: '企业', mask_person: '人名', mask_project: '项目', mask_money: '金额', mask_contact: '联系方式/证件', mask_equity: '股权', mask_pct: '比率', mask_public: '公共机构' };
    pe.textContent = '团队策略「' + pol.name + '」生效中：' + [pol.require.length ? '必须脱敏 ' + pol.require.map(k => L[k] || k).join('、') : '', pol.numMode ? '金额统一处理' : '', pol.noVaultExport ? '不允许导出还原对照' : ''].filter(Boolean).join('；');
    pe.hidden = false;
  } else pe.hidden = true;
}
function esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === b));
  ['mask', 'restore', 'set'].forEach(t => { $('#t-' + t).hidden = t !== b.dataset.t; });
});

$('#doMask').onclick = async () => {
  const r = await send({ cmd: 'mask', text: $('#src').value });
  if (r.err) return ($('#maskInfo').textContent = r.err);
  $('#out').value = r.masked;
  const k = Object.entries(r.kinds).map(([t, n]) => (LABEL[t] || t) + ' ' + n).join('、');
  $('#maskInfo').textContent = '替换 ' + r.n + ' 处' + (k ? '：' + k : '') + (r.residual ? '；' + r.residual + ' 处残留提示' : '') + (r.suggestions.length ? '；疑似未确认：' + r.suggestions.slice(0, 5).join('、') : '');
  $('#insert').disabled = $('#copy').disabled = !r.masked;
};
$('#insert').onclick = async () => {
  const r = await send({ cmd: 'insert', text: $('#out').value });
  $('#maskInfo').textContent = r.ok ? '已插入。' : '插入失败：先在网页里点一下输入框，再打开本窗口点插入；也可以复制后粘贴。';
  if (r.ok) window.close();
};
$('#copy').onclick = async () => { await navigator.clipboard.writeText($('#out').value); $('#maskInfo').textContent = '已复制'; };

$('#doRestore').onclick = async () => {
  const r = await send({ cmd: 'restore', text: $('#ai').value });
  if (r.err) return ($('#resInfo').textContent = r.err);
  $('#back').value = r.restored;
  $('#copyBack').disabled = false;
  $('#resInfo').textContent = r.unchanged ? (r.others.length ? '当前项目没有这些代号，可能属于：' + r.others.map(p => p.name).join('、') : '没有可还原的代号') : (r.estimated ? '含 ' + r.estimated + ' 处 AI 推算的数字，已换回真实量级，请核对' : '已还原');
};
$('#copyBack').onclick = async () => { await navigator.clipboard.writeText($('#back').value); $('#resInfo').textContent = '已复制'; };

$('#proj').onchange = async e => { await send({ cmd: 'switchProject', id: e.target.value }); refresh(); };
$('#newProj').onclick = async () => { const n = prompt('项目名称（例如客户或交易代号）'); if (!n) return; await send({ cmd: 'newProject', name: n }); refresh(); };
$('#addNames').onclick = async () => { const r = await send({ cmd: 'addNames', text: $('#names').value }); $('#namesInfo').textContent = '已加入 ' + r.n + ' 个'; $('#names').value = ''; refresh(); };
$('#applyPreset').onclick = async () => { const r = await send({ cmd: 'preset', key: $('#preset').value }); $('#presetInfo').textContent = r.err || ('已套用' + (r.rules ? '，新增 ' + r.rules + ' 条规则' : '')); refresh(); };
document.querySelectorAll('[data-k]').forEach(c => c.onchange = () => send({ cmd: 'setOpt', k: c.dataset.k, v: c.checked }));
// 弹窗里打开文件选择框，部分系统会把弹窗关掉：在弹窗里点"导入"时改为打开一个标签页
const IN_TAB = location.hash === '#tab';
if (IN_TAB) { document.body.classList.add('in-tab'); document.querySelector('.tab[data-t=set]').click(); }
else document.querySelector('.filebtn').addEventListener('click', ev => { ev.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL('popup.html#tab') }); window.close(); });
$('#packFile').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  const text = await f.text();
  let r = await send({ cmd: 'importPack', text });
  if (r.needPass) { const pass = prompt('这个规则包设了口令，请输入：'); if (!pass) return; r = await send({ cmd: 'importPack', text, pass }); }
  $('#packInfo').textContent = r.err ? '导入失败：' + r.err : '已导入：企业 ' + r.n.ORG + '、人名 ' + r.n.PERSON + '、规则 ' + r.n.rules + (r.n.policy ? '；团队策略已生效' : '');
  refresh();
};
$('#exportVault').onclick = async () => {
  const r = await send({ cmd: 'exportVault' });
  if (r.err) return alert(r.err);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([r.json], { type: 'application/json' }));
  a.download = '还原对照-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
};
refresh();
