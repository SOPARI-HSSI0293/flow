/* Simulator alur BPMN sederhana: token berjalan, berhenti di gateway pilihan untuk dipilih pengguna. */
window.createSimulator = function (modeler) {
  const canvas = modeler.get('canvas');
  const eventBus = modeler.get('eventBus');
  const registry = modeler.get('elementRegistry');
  const $ = id => document.getElementById(id);
  const label = bo => bo.name || bo.id;
  const CHOICE_TYPES = ['bpmn:ExclusiveGateway', 'bpmn:InclusiveGateway', 'bpmn:EventBasedGateway'];

  let on = false, started = false, timer = null;
  let tokens = [], arrived = {}, done = new Set(), pending = null, choice = null;

  /* ---------- tampilan ---------- */
  function log(msg, cls) {
    const d = document.createElement('div');
    d.textContent = msg; if (cls) d.className = cls;
    $('s-log').appendChild(d); $('s-log').scrollTop = 1e9;
  }
  function refresh() {
    registry.forEach(el => {
      if (!el.parent) return;
      ['sim-active', 'sim-done', 'sim-option'].forEach(c => canvas.removeMarker(el.id, c));
    });
    if (!on) return;
    done.forEach(id => canvas.addMarker(id, 'sim-done'));
    const act = new Set(tokens); if (pending) act.add(pending);
    act.forEach(id => canvas.addMarker(id, 'sim-active'));
    if (choice) choice.options.forEach(o => canvas.addMarker(o.elId, 'sim-option'));
  }
  function renderChoice() {
    const c = $('s-choice'); c.textContent = '';
    if (!choice) return;
    const h = document.createElement('div'); h.className = 'sim-q'; h.textContent = choice.title + ' (klik tombol atau panah di diagram)';
    c.appendChild(h);
    choice.options.forEach(o => {
      const b = document.createElement('button'); b.textContent = o.text; b.onclick = () => pick(o); c.appendChild(b);
    });
  }
  function setPlayLabel() { $('s-play').textContent = timer ? 'Jeda' : 'Putar'; }

  /* ---------- logika ---------- */
  function reset() {
    clearInterval(timer); timer = null;
    tokens = []; arrived = {}; done = new Set(); pending = null; choice = null; started = false;
    if ($('s-log')) { $('s-log').textContent = ''; $('s-choice').textContent = ''; setPlayLabel(); }
    refresh();
  }
  function start() {
    reset();
    const starts = registry.filter(e => e.type === 'bpmn:StartEvent' &&
      !(e.businessObject.$parent && e.businessObject.$parent.triggeredByEvent));
    if (!starts.length) { log('Tidak ada Start Event di diagram.', 'sim-err'); return false; }
    started = true;
    if (starts.length === 1) { tokens.push(starts[0].id); log('Mulai dari “' + label(starts[0].businessObject) + '”.'); }
    else {
      choice = { title: 'Pilih titik mulai', options: starts.map(s => ({
        elId: s.id, text: label(s.businessObject),
        apply: () => { tokens.push(s.id); log('Mulai dari “' + label(s.businessObject) + '”.'); } })) };
      renderChoice();
    }
    refresh(); return true;
  }
  function finish(msg) {
    clearInterval(timer); timer = null; setPlayLabel();
    log(msg || 'Selesai: semua alur telah berakhir.', 'sim-ok');
    started = false; tokens = []; pending = null; refresh();
  }
  function pick(o) {
    o.apply(); choice = null; pending = null; renderChoice(); refresh();
  }
  function move(id) {
    const el = registry.get(id), bo = el.businessObject, t = bo.$type, name = label(bo);
    done.add(id);
    log('• ' + name);
    if (t === 'bpmn:EndEvent') { log('  berakhir di “' + name + '”'); return; }
    const outs = bo.outgoing || [], ins = bo.incoming || [];
    if (t === 'bpmn:ParallelGateway' && ins.length > 1) {
      arrived[id] = (arrived[id] || 0) + 1;
      if (arrived[id] < ins.length) { log('  menunggu cabang lain di “' + name + '”'); return; }
      arrived[id] = 0;
    }
    if (!outs.length) { log('  alur berhenti di “' + name + '” (tidak ada panah keluar)', 'sim-err'); return; }
    if (CHOICE_TYPES.includes(t) && outs.length > 1) {
      pending = id;
      choice = { title: 'Pilih alur dari “' + name + '”', options: outs.map(f => ({
        elId: f.id, text: f.name || ('menuju ' + label(f.targetRef)),
        apply: () => { done.add(f.id); tokens.push(f.targetRef.id); log('  dipilih: ' + (f.name || label(f.targetRef))); } })) };
      renderChoice(); return;
    }
    outs.forEach(f => { done.add(f.id); tokens.push(f.targetRef.id); });
  }
  function step() {
    if (!started) return;
    if (choice) return;
    if (!tokens.length) { finish(); return; }
    move(tokens.shift());
    refresh();
    if (!choice && !tokens.length) finish();
  }

  /* ---------- kontrol ---------- */
  $('s-step').onclick = () => { if (!started) start(); else step(); };
  $('s-play').onclick = () => {
    if (timer) { clearInterval(timer); timer = null; setPlayLabel(); return; }
    if (!started && !start()) return;
    timer = setInterval(step, 800); setPlayLabel();
  };
  $('s-reset').onclick = reset;
  $('s-close').onclick = () => toggle(false);

  function toggle(v) {
    on = typeof v === 'boolean' ? v : !on;
    reset();
    $('simbar').hidden = !on;
    document.body.classList.toggle('sim', on);
    $('b-sim').classList.toggle('active', on);
    if (on) canvas.zoom('fit-viewport', 'auto');
  }

  // Saat simulasi aktif: diagram tidak bisa diedit, klik panah/elemen dipakai untuk memilih alur
  const block = e => {
    if (!on || !e.element || e.element === canvas.getRootElement()) return;
    if (e.type === 'element.click' && choice) {
      const o = choice.options.find(o => o.elId === e.element.id);
      if (o) pick(o);
    }
    return false;
  };
  ['element.mousedown', 'element.click', 'element.dblclick'].forEach(n => eventBus.on(n, 5000, block));

  return { toggle, reset };
};
