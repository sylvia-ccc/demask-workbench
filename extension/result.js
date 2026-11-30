(async () => {
  const rid = decodeURIComponent(location.hash.slice(1));
  if (!/^demask\.result\.[a-z0-9]+$/.test(rid)) return;
  const r = (await chrome.storage.session.get(rid))[rid] || {};
  await chrome.storage.session.remove(rid);   // 真实内容不多留
  document.querySelector('#txt').value = r.text || '';
  document.querySelector('#info').textContent = r.unchanged
    ? ((r.others && r.others.length) ? '当前项目里没有这些代号，可能属于：' + r.others.map(p => p.name).join('、') + '（在扩展弹窗里切换项目后再还原）' : '选中的内容里没有可还原的代号')
    : (r.estimated ? '含 ' + r.estimated + ' 处 AI 推算的数字，已按同一系数换回真实量级，请核对' : '已还原');
})();
document.querySelector('#copy').onclick = async () => { await navigator.clipboard.writeText(document.querySelector('#txt').value); document.querySelector('#info').textContent = '已复制'; };
document.querySelector('#close').onclick = () => window.close();
