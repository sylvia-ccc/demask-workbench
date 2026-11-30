const $ = s => document.querySelector(s);
const send = msg => chrome.runtime.sendMessage(msg);
const LABEL = { ORG: '机构', PERSON: '人名', MONEY: '金额', PHONE: '电话', IDCARD: '证件', BANK: '账户', EMAIL: '邮箱', ADDR: '地址', PROJECT: '项目' };

async function refresh() {
  const s = await send({ cmd: 'state' });
  $('#proj').innerHTML = s.projects.map(p => `<option value="${p.id}"${p.current ? ' selected' : ''}>${esc(p.name)}（${p.entities}）</option>`).join('') || '<option>默认项目</option>';
  $('#preset').innerHTML = s.presets.map(p => `<option value="${p.k}">${esc(p.label)}</option>`).join('');
  document.querySelectorAll('[data-k]').forEach(c => { c.checked = !!(s.opts || {})[c.dataset.k]; });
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
$('#exportVault').onclick = async () => {
  const r = await send({ cmd: 'exportVault' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([r.json], { type: 'application/json' }));
  a.download = '还原对照-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
};
refresh();
