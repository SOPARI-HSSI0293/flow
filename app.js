(() => {
  const $ = id => document.getElementById(id);
  const NEW_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1" name="Mulai"/>
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">
        <dc:Bounds x="180" y="160" width="36" height="36"/>
        <bpmndi:BPMNLabel><dc:Bounds x="184" y="203" width="29" height="14"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

  // Nama global UMD properties panel: BpmnJSPropertiesPanel
  const PP = window.BpmnJSPropertiesPanel;
  const opts = { container: '#canvas', keyboard: { bindTo: document } };
  if (PP) {
    opts.propertiesPanel = { parent: '#props' };
    opts.additionalModules = [PP.BpmnPropertiesPanelModule, PP.BpmnPropertiesProviderModule];
  }
  const modeler = new BpmnJS(opts);
  if (!PP) setTimeout(() => toast('Properties panel gagal dimuat dari CDN; editor tetap berjalan.', true), 500);

  let current = { id: null };   // id file di Drive (null = belum pernah disimpan)
  let dirty = false;

  /* ---------- util ---------- */
  let toastTimer;
  function toast(msg, err) {
    const t = $('toast');
    t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', 3000);
  }
  const safeName = () => ($('name').value.trim() || 'diagram').replace(/[\\/:*?"<>|]+/g, '-');
  function setDirty(v) { dirty = v; $('state').textContent = v ? 'Belum disimpan' : 'Tersimpan'; }
  function download(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function load(xml, name, id) {
    try {
      await modeler.importXML(xml);
      modeler.get('canvas').zoom('fit-viewport');
      current = { id: id || null };
      if (name) $('name').value = name;
      setDirty(false);
    } catch (e) { toast('File BPMN tidak valid: ' + e.message, true); }
  }
  const getXML = async () => (await modeler.saveXML({ format: true })).xml;

  /* ---------- konfigurasi cloud ---------- */
  const cfg = () => ({ url: localStorage.getItem('bpmn.url') || '', token: localStorage.getItem('bpmn.token') || '' });
  async function api(body) {
    const c = cfg();
    if (!c.url) { $('dlg-cfg').showModal(); throw new Error('Isi URL Web App di Pengaturan dulu.'); }
    const r = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // text/plain agar tanpa preflight CORS
      body: JSON.stringify({ ...body, token: c.token })
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'Permintaan gagal');
    return j;
  }

  /* ---------- aksi file lokal ---------- */
  $('b-new').onclick = () => {
    if (dirty && !confirm('Perubahan belum disimpan. Buat diagram baru?')) return;
    load(NEW_XML, 'diagram-baru', null);
  };
  $('b-open').onclick = () => $('file').click();
  $('file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    await load(await f.text(), f.name.replace(/\.(bpmn|xml)$/i, ''), null);
    e.target.value = '';
  };
  $('b-save').onclick = async () => download(safeName() + '.bpmn', await getXML(), 'application/xml');
  $('b-svg').onclick = async () => download(safeName() + '.svg', (await modeler.saveSVG()).svg, 'image/svg+xml');
  $('b-png').onclick = async () => {
    const { svg } = await modeler.saveSVG();
    const img = new Image(), scale = 2;
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width * scale; c.height = img.height * scale;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.scale(scale, scale); x.drawImage(img, 0, 0);
      c.toBlob(b => download(safeName() + '.png', b, 'image/png'));
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  /* ---------- undo / zoom ---------- */
  $('b-undo').onclick = () => modeler.get('commandStack').undo();
  $('b-redo').onclick = () => modeler.get('commandStack').redo();
  $('b-zin').onclick = () => modeler.get('zoomScroll').stepZoom(1);
  $('b-zout').onclick = () => modeler.get('zoomScroll').stepZoom(-1);
  $('b-fit').onclick = () => modeler.get('canvas').zoom('fit-viewport', 'auto');
  modeler.on('commandStack.changed', () => setDirty(true));
  $('name').oninput = () => setDirty(true);

  /* ---------- Google Drive + Sheets ---------- */
  async function cloudSave() {
    try {
      $('state').textContent = 'Menyimpan…';
      const j = await api({ action: 'save', id: current.id, name: safeName(), xml: await getXML() });
      current.id = j.id; setDirty(false);
      toast('Tersimpan di Drive (versi ' + j.version + ')');
    } catch (e) { setDirty(true); toast(e.message, true); }
  }
  $('b-cloud-save').onclick = cloudSave;

  async function cloudList() {
    const body = $('list-body');
    body.innerHTML = '<div class="empty">Memuat…</div>';
    $('dlg-list').showModal();
    try {
      const { items } = await api({ action: 'list' });
      if (!items.length) { body.innerHTML = '<div class="empty">Belum ada diagram. Klik “Simpan ke Drive” untuk menyimpan yang pertama.</div>'; return; }
      body.innerHTML = '<table><thead><tr><th>Nama</th><th>Versi</th><th>Diubah</th><th></th></tr></thead><tbody></tbody></table>';
      const tb = body.querySelector('tbody');
      items.forEach(it => {
        const tr = document.createElement('tr');
        const td = (t) => { const c = document.createElement('td'); c.textContent = t; tr.appendChild(c); };
        td(it.name); td(it.version); td(new Date(it.updatedAt).toLocaleString('id-ID'));
        const act = document.createElement('td');
        const bo = Object.assign(document.createElement('button'), { textContent: 'Buka' });
        const bd = Object.assign(document.createElement('button'), { textContent: 'Hapus' });
        bo.onclick = async () => {
          if (dirty && !confirm('Perubahan belum disimpan. Tetap buka?')) return;
          try { const j = await api({ action: 'get', id: it.id }); $('dlg-list').close(); await load(j.xml, it.name, it.id); }
          catch (e) { toast(e.message, true); }
        };
        bd.onclick = async () => {
          if (!confirm('Hapus “' + it.name + '” dari Drive?')) return;
          try { await api({ action: 'delete', id: it.id }); if (current.id === it.id) current.id = null; cloudList(); }
          catch (e) { toast(e.message, true); }
        };
        act.append(bo, bd); tr.appendChild(act); tb.appendChild(tr);
      });
    } catch (e) { body.innerHTML = ''; const d = document.createElement('div'); d.className = 'empty'; d.textContent = e.message; body.appendChild(d); }
  }
  $('b-cloud-open').onclick = cloudList;
  $('list-close').onclick = () => $('dlg-list').close();

  $('b-cfg').onclick = () => { $('cfg-url').value = cfg().url; $('cfg-token').value = cfg().token; $('dlg-cfg').showModal(); };
  $('cfg-cancel').onclick = () => $('dlg-cfg').close();
  $('cfg-ok').onclick = () => {
    localStorage.setItem('bpmn.url', $('cfg-url').value.trim());
    localStorage.setItem('bpmn.token', $('cfg-token').value);
    $('dlg-cfg').close(); toast('Pengaturan disimpan');
  };

  /* ---------- pintasan & penutup ---------- */
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); cfg().url ? cloudSave() : $('b-save').click(); }
  });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  load(NEW_XML, 'diagram-baru', null);
})();
