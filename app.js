/* 画面の組み立て。計算はすべて calc.js（window.Calc）で行う。 */
(function () {
  'use strict';
  const C = window.Calc;
  const $ = (sel, el = document) => el.querySelector(sel);

  // ---------- 試薬リスト（プリセット + ブラウザ保存分） ----------
  const STORE_KEY = 'conc-calc.reagents.v1';
  function loadCustom() {
    try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function saveCustom(list) { try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* 保存できない環境 */ } }
  let custom = loadCustom();
  const reagents = () => C.PRESETS.map((p) => Object.assign({ builtin: true }, p)).concat(custom);
  const reagentSelects = [];

  // ---------- 小さな DOM ヘルパー ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  let uid = 0;
  const num = (input) => { const s = String(input.value).trim().replace(/,/g, '').replace(/×10\^?/i, 'e'); return s === '' ? NaN : Number(s); };

  function unitSelect(units, def) {
    const s = h('select', { class: 'unit' });
    for (const u of units) s.append(h('option', { value: u, text: u, selected: u === def }));
    return s;
  }
  /** ラベル付きの数値入力（単位プルダウンつき） */
  function field(label, opt = {}) {
    const id = 'f' + (++uid);
    const input = h('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: opt.placeholder || '', value: opt.value != null ? opt.value : '' });
    const unit = opt.units ? unitSelect(opt.units, opt.unit) : (opt.fixedUnit ? h('span', { class: 'unit fixed', text: opt.fixedUnit }) : null);
    const row = h('div', { class: 'field' + (opt.optional ? ' optional' : '') },
      h('label', { for: id, text: label + (opt.optional ? '（任意）' : '') }),
      h('div', { class: 'inputs' }, input, unit),
      opt.hint ? h('div', { class: 'hint', text: opt.hint }) : null);
    return { row, input, unit, get value() { return num(input); }, get u() { return unit && unit.value; } };
  }
  function selectField(label, options, def) {
    const id = 'f' + (++uid);
    const sel = h('select', { id });
    for (const o of options) sel.append(h('option', { value: o.value, text: o.label, selected: o.value === def }));
    return { row: h('div', { class: 'field' }, h('label', { for: id, text: label }), h('div', { class: 'inputs' }, sel)), sel, get value() { return sel.value; } };
  }

  /** 試薬プルダウン + 分子量欄。選ぶと分子量が入り、手で書き換えもできる */
  function reagentField(mwLabel = '分子量', opt = {}) {
    const id = 'f' + (++uid);
    const sel = h('select', { id, class: 'reagent' });
    const mw = field(mwLabel, { fixedUnit: 'g/mol', placeholder: '例: 1134.55', hint: '水和物は試薬ラベル・CoA の値に書き換えてください', optional: opt.optional });
    const note = h('div', { class: 'hint note' });
    function fill() {
      const cur = sel.value;
      sel.textContent = '';
      sel.append(h('option', { value: '', text: '— 試薬を選ぶ（手入力も可） —' }));
      reagents().forEach((r, i) => sel.append(h('option', { value: String(i), text: `${r.name}（${r.mw}）` })));
      sel.value = cur && Number(cur) < reagents().length ? cur : '';
    }
    sel.addEventListener('change', () => {
      const r = reagents()[Number(sel.value)];
      if (sel.value !== '' && r) { mw.input.value = r.mw; note.textContent = r.note || ''; if (opt.onPick) opt.onPick(r); }
      else note.textContent = '';
      mw.input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    fill();
    reagentSelects.push(fill);
    const row = h('div', { class: 'reagent-block' }, h('div', { class: 'field' }, h('label', { for: id, text: '試薬' }), h('div', { class: 'inputs' }, sel)), note, mw.row);
    if (opt.defaultName) {
      const i = reagents().findIndex((r) => r.name === opt.defaultName);
      if (i >= 0) { sel.value = String(i); mw.input.value = reagents()[i].mw; note.textContent = reagents()[i].note || ''; }
    }
    if (opt.defaultMw != null && !mw.input.value) mw.input.value = opt.defaultMw;
    return { row, mw, sel, get name() { const r = reagents()[Number(sel.value)]; return sel.value !== '' && r ? r.name : ''; } };
  }

  function purityField() {
    return field('純度', { fixedUnit: '%', placeholder: '100', optional: true, hint: '入れると純度で補正します' });
  }
  const purityOf = (f) => { const v = f.value; return Number.isFinite(v) ? v / 100 : 1; };

  // ---------- 結果表示 ----------
  function resultBox() { return h('div', { class: 'result', 'aria-live': 'polite' }); }
  function show(box, r) {
    box.textContent = '';
    if (!r) { box.append(h('p', { class: 'empty', text: '値を入力すると結果がここに出ます' })); return; }
    for (const m of r.main) box.append(h('p', { class: 'main' }, m));
    if (r.sub) for (const s of r.sub) box.append(h('p', { class: 'sub' }, s));
    if (r.warnings && r.warnings.length) {
      const ul = h('ul', { class: 'warn' });
      r.warnings.forEach((w) => ul.append(h('li', { text: w })));
      box.append(ul);
    }
    if (r.options && r.options.length) {
      const div = h('div', { class: 'options' });
      r.options.forEach((o) => div.append(h('div', { class: 'option' }, h('strong', { text: o.title }), h('span', { text: ' ' + o.text }))));
      box.append(div);
    }
    if (r.steps && r.steps.length) {
      const det = h('details', { open: true }, h('summary', { text: '計算過程' }));
      const ol = h('ol', { class: 'steps' });
      r.steps.forEach((s) => ol.append(h('li', { text: s })));
      det.append(ol);
      box.append(det);
    }
  }
  function showError(box, e) {
    box.textContent = '';
    if (e instanceof C.CalcError) box.append(h('p', { class: 'error', text: e.message }));
    else { box.append(h('p', { class: 'error', text: '計算できませんでした' })); console.error(e); }
  }
  /** 入力が変わるたびに compute を呼び、結果を表示する */
  function live(form, box, compute, isEmpty) {
    const run = () => {
      try { if (isEmpty && isEmpty()) { show(box, null); return; } show(box, compute()); }
      catch (e) { showError(box, e); }
    };
    form.addEventListener('input', run);
    form.addEventListener('change', run);
    run();
    return run;
  }
  const bold = (t) => h('strong', { text: t });
  const line = (...parts) => h('span', null, ...parts.map((p) => (typeof p === 'string' ? document.createTextNode(p) : p)));
  const ALL_CONC = Object.keys(C.CONC);
  const VOL_UNITS = ['mL', 'µL', 'L'];
  const MASS_UNITS = ['mg', 'g', 'µg'];

  // ---------- 各タブ ----------
  const tabs = [];
  function tab(id, title, desc, build) { tabs.push({ id, title, desc, build }); }

  tab('weigh2vol', '秤量→液量', '量り取った質量から、目的濃度にするための最終液量を求めます。', (form, box) => {
    const rg = reagentField();
    const m = field('秤量値', { units: MASS_UNITS, unit: 'mg', placeholder: '例: 3.27' });
    const c = field('目的濃度', { units: C.MOLAR_UNITS, unit: 'mM', placeholder: '例: 10' });
    const p = purityField();
    form.append(rg.row, m.row, c.row, p.row);
    live(form, box, () => {
      const r = C.volumeFromMass({ mw: rg.mw.value, massG: C.mass(m.value, m.u), concM: c.value * C.CONC[c.u].f, purity: purityOf(p) });
      return { main: [line('最終液量 ', bold(C.fmtVol(r.volL)), '（メスアップ）')], steps: r.steps };
    }, () => !(m.input.value && c.input.value && rg.mw.input.value));
  });

  tab('vol2weigh', '液量→秤量', '目的濃度と最終液量から、量り取る質量を求めます。秤量値がずれたときの対応も出します。', (form, box) => {
    const rg = reagentField();
    const c = field('目的濃度', { units: C.MOLAR_UNITS, unit: 'mM', placeholder: '例: 5' });
    const v = field('最終液量', { units: VOL_UNITS, unit: 'mL', placeholder: '例: 10' });
    const p = purityField();
    const a = field('実際の秤量値', { units: MASS_UNITS, unit: 'mg', optional: true, hint: '量った後に入れると、液量の調整案と実濃度を出します' });
    form.append(rg.row, c.row, v.row, p.row, a.row);
    live(form, box, () => {
      const args = { mw: rg.mw.value, concM: c.value * C.CONC[c.u].f, volL: C.vol(v.value, v.u), purity: purityOf(p) };
      const r = C.massFromConc(args);
      const out = { main: [line('秤量 ', bold(C.fmtMass(r.massG)))], steps: r.steps, options: [] };
      if (Number.isFinite(a.value) && a.value > 0) {
        const d = C.weighDeviation(Object.assign({ actualMassG: C.mass(a.value, a.u) }, args));
        out.options.push({ title: '(a) 液量を調整する:', text: `最終液量を ${C.fmtVol(d.adjustedVolL)} にすると ${C.fmtMolar(args.concM)} になります` });
        out.options.push({ title: '(b) 液量はそのまま:', text: `${C.fmtVol(args.volL)} にした場合の実濃度は ${C.fmtMolar(d.actualConcM)} です（ラベルに記録）` });
      }
      return out;
    }, () => !(c.input.value && v.input.value && rg.mw.input.value));
  });

  tab('dilute', '希釈', 'C1V1 = C2V2。原液量と溶媒量を求めます。分取量が小さいときは中間希釈、半端なときは全量の切り上げ案を出します。', (form, box) => {
    const c1 = field('原液濃度 C1', { units: ALL_CONC, unit: 'mM', placeholder: '例: 10' });
    const c2 = field('目的濃度 C2', { units: ALL_CONC, unit: 'µM', placeholder: '例: 75' });
    const v2 = field('最終液量 V2', { units: VOL_UNITS, unit: 'µL', placeholder: '例: 4000' });
    const mw = field('分子量', { fixedUnit: 'g/mol', optional: true, hint: 'モル濃度と mg/mL などを混ぜて使うときだけ必要' });
    form.append(c1.row, c2.row, v2.row, mw.row);
    live(form, box, () => {
      const r = C.dilution({ c1: c1.value, c1Unit: c1.u, c2: c2.value, c2Unit: c2.u, v2L: C.vol(v2.value, v2.u), mw: mw.value });
      const out = { main: [line('原液 ', bold(C.fmtVol(r.v1L)), ' + 溶媒 ', bold(C.fmtVol(r.solventL)))], sub: [`全量 ${C.fmtVol(C.vol(v2.value, v2.u))}、${C.sig(r.factor, 4)} 倍希釈`], steps: r.steps, options: [], warnings: [] };
      if (r.intermediate) { out.warnings.push(`原液の分取量が ${C.fmtVol(r.v1L)} と小さく、正確に量りにくい量です`); out.options.push({ title: '中間希釈案:', text: r.intermediate.text }); }
      if (r.roundUp) out.options.push({ title: '切り上げ案:', text: r.roundUp.text });
      return out;
    }, () => !(c1.input.value && c2.input.value && v2.input.value));
  });

  tab('mix', '混合', '複数の原液を混ぜて、それぞれ指定の終濃度にします。各成分の添加量と溶媒量を求めます。', (form, box) => {
    const total = field('全量', { units: VOL_UNITS, unit: 'mL', placeholder: '例: 10' });
    const list = h('div', { class: 'mix-rows' });
    const rows = [];
    function addRow(name = '', stock = '', su = 'mM', fin = '', fu = 'µM') {
      const n = h('input', { type: 'text', placeholder: '成分名', value: name, 'aria-label': '成分名' });
      const s = h('input', { type: 'text', inputmode: 'decimal', placeholder: '原液濃度', value: stock, 'aria-label': '原液濃度' });
      const sU = unitSelect(ALL_CONC, su);
      const f = h('input', { type: 'text', inputmode: 'decimal', placeholder: '終濃度', value: fin, 'aria-label': '終濃度' });
      const fU = unitSelect(ALL_CONC, fu);
      const row = { n, s, sU, f, fU };
      const del = h('button', { type: 'button', class: 'del', 'aria-label': '削除', text: '×', onclick: () => { rows.splice(rows.indexOf(row), 1); el.remove(); form.dispatchEvent(new Event('input')); } });
      const el = h('div', { class: 'mix-row' }, n, h('div', { class: 'pair' }, h('span', { class: 'lbl', text: '原液' }), s, sU), h('div', { class: 'pair' }, h('span', { class: 'lbl', text: '終' }), f, fU), del);
      rows.push(row); list.append(el);
    }
    addRow(); addRow();
    form.append(total.row, h('h3', { text: '成分' }), list,
      h('button', { type: 'button', class: 'add', text: '＋ 成分を追加', onclick: () => { addRow(); } }));
    live(form, box, () => {
      const comps = rows.filter((r) => r.s.value.trim() || r.f.value.trim()).map((r) => ({ name: r.n.value.trim(), stock: num(r.s), stockUnit: r.sU.value, final: num(r.f), finalUnit: r.fU.value }));
      const r = C.mix({ totalL: C.vol(total.value, total.u), components: comps });
      return { main: r.rows.map((x) => line(x.name + ' ', bold(C.fmtVol(x.vL)))).concat([line('溶媒 ', bold(C.fmtVol(r.solventL)))]), sub: [`添加量の合計 ${C.fmtVol(r.sumL)}、全量 ${C.fmtVol(C.vol(total.value, total.u))}`], steps: r.steps };
    }, () => !(total.input.value && rows.some((r) => r.s.value.trim() && r.f.value.trim())));
  });

  tab('convert', '単位換算', 'M・mM・µM と mg/mL・µg/mL・w/v%・ppm を相互に換算します。モル濃度と質量濃度の間は分子量を使います。', (form, box) => {
    const v = field('値', { units: ALL_CONC, unit: 'mg/mL', placeholder: '例: 10' });
    const rg = reagentField('分子量', { optional: true });
    form.append(v.row, rg.row);
    live(form, box, () => {
      const mw = rg.mw.value;
      const kind = C.CONC[v.u].kind;
      const targets = ALL_CONC.filter((u) => u !== v.u && (C.CONC[u].kind === kind || (Number.isFinite(mw) && mw > 0)));
      const main = [];
      const first = kind === 'mass' ? 'µM' : 'mg/mL';
      const ordered = targets.includes(first) ? [first].concat(targets.filter((u) => u !== first)) : targets;
      ordered.forEach((u, i) => {
        const x = C.convertConc(v.value, v.u, u, mw);
        main.push(i === 0 ? line('= ', bold(C.sig(x, 4) + ' ' + u)) : line('= ' + C.sig(x, 4) + ' ' + u));
      });
      const steps = [];
      if (Number.isFinite(mw) && mw > 0) steps.push(kind === 'mass' ? `mol/L = (g/L) ÷ 分子量 ${C.sig(mw, 6)}` : `g/L = (mol/L) × 分子量 ${C.sig(mw, 6)}`);
      steps.push('1 mg/mL = 1 g/L、1 % (w/v) = 10 mg/mL、ppm (mg/L) は水溶液（密度 1）を仮定');
      return { main, steps, warnings: Number.isFinite(mw) && mw > 0 ? [] : ['分子量を入れるとモル濃度 ⇄ 質量濃度も換算します'] };
    }, () => !v.input.value);
  });

  tab('percent', '%・ppm', '質量パーセント濃度、w/v%、v/v%、ppm の調製量を求めます。量った値から濃度を出すこともできます。', (form, box) => {
    const type = selectField('濃度の種類', Object.entries(C.PCT).map(([k, t]) => ({ value: k, label: t.label })), 'w/w');
    const mode = selectField('計算', [{ value: 'prep', label: '目的濃度 → 溶質量' }, { value: 'rev', label: '溶質量 → 濃度' }], 'prep');
    const val = field('目的濃度', { placeholder: '例: 5' });
    const sol = field('溶質量', { placeholder: '例: 3' });
    const tot = field('全量', { placeholder: '例: 200' });
    const p = purityField();
    form.append(type.row, mode.row, val.row, sol.row, tot.row, p.row);
    function relabel() {
      const t = C.PCT[type.value];
      const unitTxt = type.value.startsWith('ppm') ? 'ppm' : '%';
      val.row.querySelector('label').textContent = '目的濃度（' + unitTxt + '）';
      sol.row.querySelector('label').textContent = '溶質量（' + t.solute + '）';
      tot.row.querySelector('label').textContent = '全量（溶液の' + (t.total === 'g' ? '質量 g' : '体積 mL') + '）';
      const prep = mode.value === 'prep';
      val.row.hidden = !prep; p.row.hidden = !prep; sol.row.hidden = prep;
    }
    form.addEventListener('change', relabel); relabel();
    live(form, box, () => {
      const t = C.PCT[type.value];
      const unitTxt = type.value.startsWith('ppm') ? ' ppm' : ' %';
      if (mode.value === 'prep') {
        const r = C.percentPrep({ type: type.value, value: val.value, total: tot.value, purity: purityOf(p) });
        const main = [line('溶質 ', bold(C.sig(r.solute, 4) + ' ' + r.soluteUnit))];
        if (r.solvent != null) main.push(line('溶媒 ', bold(C.sig(r.solvent, 4) + ' g')));
        return { main, steps: r.steps, warnings: type.value === 'v/v' ? ['v/v% は混合時の体積変化を考えない近似です'] : [] };
      }
      const r = C.percentFromAmounts({ type: type.value, solute: sol.value, total: tot.value });
      return { main: [line('濃度 ', bold(C.sig(r.value, 4) + unitTxt))], sub: [t.label], steps: r.steps };
    }, () => !(tot.input.value && (mode.value === 'prep' ? val.input.value : sol.input.value)));
  });

  tab('buffer', '緩衝液', 'Henderson–Hasselbalch 式で、酸型と塩基型の量を求めます。最後は pH メーターで合わせてください。', (form, box) => {
    const preset = selectField('緩衝剤', [{ value: '', label: '— 任意（pKa を入力） —' }].concat(C.BUFFERS.map((b, i) => ({ value: String(i), label: `${b.name}（pKa ${b.pKa}）` }))), '');
    const pKa = field('pKa', { placeholder: '例: 7.20', hint: '値は 25 °C の目安。Tris は温度で大きく変わります（約 −0.03/°C）' });
    const pH = field('目的 pH', { placeholder: '例: 7.4' });
    const tc = field('緩衝液濃度（酸型 + 塩基型）', { units: C.MOLAR_UNITS, unit: 'mM', placeholder: '例: 50' });
    const v = field('最終液量', { units: VOL_UNITS, unit: 'mL', placeholder: '例: 100' });
    const mode = selectField('調製方法', [
      { value: 'stocks', label: '酸型と塩基型の原液を混ぜる' },
      { value: 'solids', label: '酸型と塩基型の固体を量る' },
      { value: 'titrate', label: '酸型だけ量り、強塩基で pH を合わせる' },
    ], 'stocks');
    const sa = field('酸型原液の濃度', { units: C.MOLAR_UNITS, unit: 'M', placeholder: '例: 1' });
    const sb = field('塩基型原液の濃度', { units: C.MOLAR_UNITS, unit: 'M', placeholder: '例: 1' });
    const ma = field('酸型の分子量', { fixedUnit: 'g/mol', placeholder: '例: 137.99 (NaH₂PO₄·H₂O)' });
    const mb = field('塩基型の分子量', { fixedUnit: 'g/mol', placeholder: '例: 268.07 (Na₂HPO₄·7H₂O)' });
    const tt = field('強塩基（NaOH など）の濃度', { units: C.MOLAR_UNITS, unit: 'M', placeholder: '例: 1' });
    form.append(preset.row, pKa.row, pH.row, tc.row, v.row, mode.row, sa.row, sb.row, ma.row, mb.row, tt.row);
    preset.sel.addEventListener('change', () => { const b = C.BUFFERS[Number(preset.value)]; if (preset.value !== '' && b) pKa.input.value = b.pKa; });
    function vis() { const m = mode.value; sa.row.hidden = sb.row.hidden = m !== 'stocks'; ma.row.hidden = m === 'stocks'; mb.row.hidden = m !== 'solids'; tt.row.hidden = m !== 'titrate'; }
    form.addEventListener('change', vis); vis();
    live(form, box, () => {
      const m = mode.value;
      const r = C.buffer({
        pKa: pKa.value, pH: pH.value, totalM: tc.value * C.CONC[tc.u].f, volL: C.vol(v.value, v.u), mode: m,
        stockAcidM: sa.value * C.CONC[sa.u].f, stockBaseM: sb.value * C.CONC[sb.u].f, mwAcid: ma.value, mwBase: mb.value, titrantM: tt.value * C.CONC[tt.u].f,
      });
      let main;
      if (m === 'stocks') main = [line('酸型原液 ', bold(C.fmtVol(r.acidVolL))), line('塩基型原液 ', bold(C.fmtVol(r.baseVolL))), line('水 ', bold(C.fmtVol(r.waterL)))];
      else if (m === 'solids') main = [line('酸型 ', bold(C.fmtMass(r.acidMassG))), line('塩基型 ', bold(C.fmtMass(r.baseMassG)))];
      else main = [line('酸型 ', bold(C.fmtMass(r.acidMassG))), line('強塩基 約 ', bold(C.fmtVol(r.titrantVolL)))];
      return { main, sub: [`[塩基型]/[酸型] = ${C.sig(r.ratio, 4)}`], steps: r.steps, warnings: r.warnings.concat(['イオン強度と温度で実際の pH はずれます。最後に pH メーターで確認してください']) };
    }, () => !(pKa.input.value && pH.input.value && tc.input.value && v.input.value));
  });

  tab('element', '元素濃度', 'ホウ素などの元素濃度（mg/L）を指定して、塩の秤量値を求めます。', (form, box) => {
    let nA;
    const rg = reagentField('塩の分子量', { defaultName: 'Na2B12H12', onPick: (r) => { if (r.nB) nA.input.value = r.nB; } });
    const el = selectField('元素', Object.entries(C.ATOMIC_MASS).map(([k, m]) => ({ value: k, label: `${k}（${m}）` })), 'B');
    const ec = field('元素濃度', { fixedUnit: 'mg/L', placeholder: '例: 10' });
    const v = field('液量', { units: VOL_UNITS, unit: 'mL', placeholder: '例: 10' });
    nA = field('1分子あたりの原子数', { placeholder: '例: 12', value: 12 });
    const p = purityField();
    form.append(rg.row, el.row, ec.row, v.row, nA.row, p.row);
    live(form, box, () => {
      const r = C.elementPrep({ elemMgL: ec.value, volL: C.vol(v.value, v.u), mw: rg.mw.value, nAtoms: nA.value, atomicMass: C.ATOMIC_MASS[el.value], purity: purityOf(p) });
      const w = r.massG < 1e-3 ? [`秤量値が ${C.fmtMass(r.massG)} と小さいため、濃い原液を作ってから希釈するのがおすすめです`] : [];
      return { main: [line('塩 ', bold(C.fmtMass(r.massG)))], sub: [`塩としての濃度 ${C.fmtMolar(r.saltMolarM)}`], steps: r.steps, warnings: w };
    }, () => !(ec.input.value && v.input.value && rg.mw.input.value && nA.input.value));
  });

  tab('reference', '参照換算', '以前の調製（質量・液量・濃度）を基準に、新しく量った質量から液量を求めます。分子量が分からないときに便利です。', (form, box) => {
    const rm = field('参照の質量', { units: MASS_UNITS, unit: 'mg', placeholder: '例: 37.42' });
    const rv = field('参照の液量', { units: VOL_UNITS, unit: 'mL', placeholder: '例: 10' });
    const rc = field('参照の濃度', { units: C.MOLAR_UNITS, unit: 'mM', placeholder: '例: 9.80' });
    const nm = field('新しい質量', { units: MASS_UNITS, unit: 'mg', placeholder: '例: 35.12' });
    const tc = field('目的濃度', { units: C.MOLAR_UNITS, unit: 'mM', optional: true, hint: '空欄なら参照と同じ濃度' });
    form.append(h('h3', { text: '参照' }), rm.row, rv.row, rc.row, h('h3', { text: '今回' }), nm.row, tc.row);
    live(form, box, () => {
      const t = Number.isFinite(tc.value) ? tc.value * C.CONC[tc.u].f : null;
      const r = C.fromReference({ refMassG: C.mass(rm.value, rm.u), refVolL: C.vol(rv.value, rv.u), refConcM: rc.value * C.CONC[rc.u].f, newMassG: C.mass(nm.value, nm.u), targetConcM: t });
      return { main: [line('最終液量 ', bold(C.fmtVol(r.volL)), `（${C.fmtMolar(r.targetConcM)}）`)], steps: r.steps };
    }, () => !(rm.input.value && rv.input.value && rc.input.value && nm.input.value));
  });

  tab('stewart', 'Stewart法', 'リン脂質の定量。A488 から、クロロホルム中の濃度を経て試料の脂質濃度（mM）を求めます。検量線は標準点から計算することもできます。', (form, box) => {
    const D = C.STEWART_DEFAULT;
    const slope = field('傾き', { fixedUnit: 'A/(µg/mL)', value: D.slope });
    const icpt = field('切片', { fixedUnit: 'A', value: D.intercept });
    const lo = field('検量線の範囲 下限', { fixedUnit: 'µg/mL', value: D.range[0] });
    const hi = field('検量線の範囲 上限', { fixedUnit: 'µg/mL', value: D.range[1] });
    const r2out = h('p', { class: 'hint', text: '初期値は 2026/6/5 の検量線（R² 0.940）。検量線を作り直したら書き換えてください。' });

    // 標準点（任意）
    const stdRows = h('tbody');
    const defaults = [[0, 0.044033], [6.25, 0.046133], [12.5, 0.052767], [25, 0.081867], [37.5, 0.1285], [50, 0.208633], [62.5, 0.269067]];
    const stdInputs = [];
    function addStd(x = '', y = '') {
      const xi = h('input', { type: 'text', inputmode: 'decimal', value: x, 'aria-label': '濃度 µg/mL' });
      const yi = h('input', { type: 'text', inputmode: 'decimal', value: y, 'aria-label': 'A488' });
      stdInputs.push([xi, yi]);
      stdRows.append(h('tr', null, h('td', null, xi), h('td', null, yi)));
    }
    defaults.forEach(([x, y]) => addStd(x, y));
    const fitMsg = h('p', { class: 'hint' });
    const fitBtn = h('button', { type: 'button', class: 'add', text: '標準点から検量線を計算して上に反映', onclick: () => {
      try {
        const pts = stdInputs.map(([x, y]) => [num(x), num(y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
        const f = C.linreg(pts.map((p) => p[0]), pts.map((p) => p[1]));
        slope.input.value = C.sig(f.slope, 8); icpt.input.value = C.sig(f.intercept, 8);
        lo.input.value = Math.min(...pts.map((p) => p[0])); hi.input.value = Math.max(...pts.map((p) => p[0]));
        fitMsg.textContent = `傾き ${C.sig(f.slope, 6)}、切片 ${C.sig(f.intercept, 6)}、R² ${C.sig(f.r2, 4)}（${pts.length} 点）`;
        r2out.textContent = `標準点から計算した検量線（R² ${C.sig(f.r2, 4)}）`;
        form.dispatchEvent(new Event('input'));
      } catch (e) { fitMsg.textContent = e.message; }
    } });
    const std = h('details', { class: 'std' }, h('summary', { text: '標準点から検量線を計算する' }),
      h('p', { class: 'hint', text: '横軸はクロロホルム中のリン脂質濃度（µg/mL）。初期値は Stewart_calibration.xlsx の値です。' }),
      h('table', { class: 'std-table' }, h('thead', null, h('tr', null, h('th', { text: '濃度 µg/mL' }), h('th', { text: 'A488' }))), stdRows),
      h('button', { type: 'button', class: 'add', text: '＋ 点を追加', onclick: () => addStd() }), fitBtn, fitMsg);

    const rg = reagentField('脂質の分子量', { defaultName: 'EYPC', defaultMw: 775 });
    const vc = field('クロロホルム量', { fixedUnit: 'mL', value: 2 });

    // 試料（複数）
    const sampleList = h('div', { class: 'mix-rows' });
    const samples = [];
    function addSample(a = '', vs = '') {
      const ai = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'A488（複数はカンマ区切り）', value: a, 'aria-label': 'A488' });
      const vi = h('input', { type: 'text', inputmode: 'decimal', placeholder: '試料量', value: vs, 'aria-label': '試料量 µL' });
      const s = { ai, vi };
      const el = h('div', { class: 'mix-row sample' }, ai, h('div', { class: 'pair' }, vi, h('span', { class: 'lbl', text: 'µL' })),
        h('button', { type: 'button', class: 'del', 'aria-label': '削除', text: '×', onclick: () => { samples.splice(samples.indexOf(s), 1); el.remove(); form.dispatchEvent(new Event('input')); } }));
      samples.push(s); sampleList.append(el);
    }
    addSample();
    form.append(h('h3', { text: '検量線' }), slope.row, icpt.row, lo.row, hi.row, r2out, std,
      h('h3', { text: '試料' }), rg.row, vc.row, sampleList,
      h('button', { type: 'button', class: 'add', text: '＋ 試料を追加（採取量違いの比較など）', onclick: () => addSample() }));

    live(form, box, () => {
      const range = Number.isFinite(lo.value) && Number.isFinite(hi.value) ? [lo.value, hi.value] : null;
      const rs = samples.filter((s) => s.ai.value.trim()).map((s) => {
        const A = s.ai.value.split(/[,、\s]+/).filter(Boolean).map(Number);
        return { vs: num(s.vi), r: C.stewart({ absorbances: A, slope: slope.value, intercept: icpt.value, sampleUL: num(s.vi), chcl3ML: vc.value, mw: rg.mw.value, range }) };
      });
      const main = rs.map((x, i) => line(rs.length > 1 ? `試料${i + 1}（${C.sig(x.vs, 4)} µL） ` : '脂質濃度 ', bold(C.sig(x.r.mM, 3) + ' mM')));
      const warnings = [];
      rs.forEach((x, i) => x.r.warnings.forEach((w) => warnings.push((rs.length > 1 ? `試料${i + 1}: ` : '') + w)));
      const lowEdge = rs.some((x) => x.r.cUgML < 12.5 && x.r.cUgML > 0);
      if (lowEdge && slope.value === D.slope) warnings.push('初期値の検量線は 0〜12.5 µg/mL で直線から外れています。この濃度域の結果は誤差が大きくなります');
      const sub = [];
      if (rs.length > 1) {
        const ms = rs.map((x) => x.r.mM);
        const m = ms.reduce((a, b) => a + b, 0) / ms.length;
        const sd = Math.sqrt(ms.reduce((s, x) => s + (x - m) ** 2, 0) / (ms.length - 1));
        sub.push(`平均 ${C.sig(m, 3)} mM、SD ${C.sig(sd, 2)} mM（${ms.length} 試料）`);
      }
      const steps = rs.length === 1 ? rs[0].r.steps : rs.flatMap((x, i) => [`— 試料${i + 1} —`].concat(x.r.steps));
      return { main, sub, warnings, steps };
    }, () => !samples.some((s) => s.ai.value.trim() && s.vi.value.trim()) || !rg.mw.input.value);
  });

  tab('reagents', '試薬リスト', 'よく使う試薬の分子量を登録できます（このブラウザに保存されます）。', (form) => {
    const name = field('試薬名', { placeholder: '例: NaCl' });
    name.input.setAttribute('inputmode', 'text');
    const mw = field('分子量', { fixedUnit: 'g/mol', placeholder: '例: 58.44' });
    const note = field('メモ', { optional: true, placeholder: '例: 無水物' });
    note.input.setAttribute('inputmode', 'text');
    const msg = h('p', { class: 'hint' });
    const table = h('tbody');
    function render() {
      table.textContent = '';
      reagents().forEach((r) => {
        const del = r.builtin ? h('span', { class: 'hint', text: '既定' }) : h('button', { type: 'button', class: 'del', 'aria-label': '削除', text: '×', onclick: () => { custom = custom.filter((c) => c !== r); saveCustom(custom); refresh(); } });
        table.append(h('tr', null, h('td', { text: r.name }), h('td', { class: 'num', text: String(r.mw) }), h('td', { text: r.note || '' }), h('td', null, del)));
      });
    }
    function refresh() { render(); reagentSelects.forEach((f) => f()); }
    form.append(name.row, mw.row, note.row,
      h('button', { type: 'button', class: 'add', text: '登録', onclick: () => {
        const n = name.input.value.trim(); const m = mw.value;
        if (!n || !(m > 0)) { msg.textContent = '試薬名と正の分子量を入れてください'; return; }
        custom.push({ name: n, mw: m, note: note.input.value.trim() }); saveCustom(custom);
        name.input.value = ''; mw.input.value = ''; note.input.value = ''; msg.textContent = `${n} を登録しました`; refresh();
      } }), msg,
      h('table', { class: 'reagent-table' }, h('thead', null, h('tr', null, h('th', { text: '試薬' }), h('th', { text: '分子量' }), h('th', { text: 'メモ' }), h('th'))), table));
    render();
    return { noResult: true };
  });

  // ---------- タブの組み立て ----------
  const nav = $('#tabs');
  const main = $('#main');
  const panels = {};
  tabs.forEach((t) => {
    const btn = h('button', { type: 'button', role: 'tab', id: 'tab-' + t.id, 'aria-controls': 'panel-' + t.id, text: t.title, onclick: () => select(t.id) });
    nav.append(btn);
    const form = h('form', { class: 'calc', onsubmit: (e) => e.preventDefault() });
    const box = resultBox();
    const panel = h('section', { role: 'tabpanel', id: 'panel-' + t.id, 'aria-labelledby': 'tab-' + t.id, hidden: true },
      h('h2', { text: t.title }), h('p', { class: 'desc', text: t.desc }));
    const ret = t.build(form, box) || {};
    if (ret.noResult) panel.append(form); else panel.append(h('div', { class: 'grid' }, form, box));
    main.append(panel);
    panels[t.id] = { btn, panel };
  });
  function select(id) {
    if (!panels[id]) id = tabs[0].id;
    for (const [k, p] of Object.entries(panels)) { const on = k === id; p.panel.hidden = !on; p.btn.setAttribute('aria-selected', on ? 'true' : 'false'); }
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    panels[id].btn.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  window.addEventListener('hashchange', () => select(location.hash.slice(1)));
  select(location.hash.slice(1));
})();
