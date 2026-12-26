/*
 * 濃度計算ロジック（画面から独立した純粋関数）
 * 内部の基本単位: 物質量濃度 mol/L、質量濃度 g/L、体積 L、質量 g
 * ブラウザでは window.Calc、Node では require('./calc.js') で使う。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 単位 ----------
  const VOL = { L: 1, mL: 1e-3, 'µL': 1e-6 };
  const MASS = { g: 1, mg: 1e-3, 'µg': 1e-6 };
  // 濃度: kind = molar (mol/L) or mass (g/L)
  const CONC = {
    M: { kind: 'molar', f: 1 },
    mM: { kind: 'molar', f: 1e-3 },
    'µM': { kind: 'molar', f: 1e-6 },
    nM: { kind: 'molar', f: 1e-9 },
    'g/L': { kind: 'mass', f: 1 },
    'mg/mL': { kind: 'mass', f: 1 },
    'mg/L': { kind: 'mass', f: 1e-3 },
    'µg/mL': { kind: 'mass', f: 1e-3 },
    'ng/mL': { kind: 'mass', f: 1e-6 },
    '% (w/v)': { kind: 'mass', f: 10 },
    'ppm (mg/L)': { kind: 'mass', f: 1e-3 },
    'ppb (µg/L)': { kind: 'mass', f: 1e-6 },
  };
  const MOLAR_UNITS = ['M', 'mM', 'µM', 'nM'];

  const ATOMIC_MASS = { B: 10.81, Na: 22.990, K: 39.098, P: 30.974, N: 14.007, Fe: 55.845, Cu: 63.546, Zn: 65.38 };

  class CalcError extends Error {}

  function need(cond, msg) { if (!cond) throw new CalcError(msg); }
  function pos(x, name) { need(Number.isFinite(x) && x > 0, name + ' には正の数を入力してください'); return x; }
  function nonneg(x, name) { need(Number.isFinite(x) && x >= 0, name + ' には0以上の数を入力してください'); return x; }

  function vol(v, u) { need(u in VOL, '体積の単位が不正です: ' + u); return v * VOL[u]; }
  function mass(m, u) { need(u in MASS, '質量の単位が不正です: ' + u); return m * MASS[u]; }

  /** 濃度を基本単位へ。mw があれば molar<->mass を相互変換できる */
  function concTo(value, unit, kind, mw) {
    const u = CONC[unit];
    need(u, '濃度の単位が不正です: ' + unit);
    const base = value * u.f;
    if (u.kind === kind) return base;
    need(Number.isFinite(mw) && mw > 0, 'モル濃度と質量濃度を換算するには分子量が必要です');
    return kind === 'molar' ? base / mw : base * mw; // g/L -> mol/L or mol/L -> g/L
  }

  function convertConc(value, from, to, mw) {
    const k = CONC[to];
    need(k, '濃度の単位が不正です: ' + to);
    return concTo(value, from, k.kind, mw) / k.f;
  }

  // ---------- 表示 ----------
  function sig(x, n) {
    if (!Number.isFinite(x)) return String(x);
    if (x === 0) return '0';
    const d = n - 1 - Math.floor(Math.log10(Math.abs(x)));
    const r = Number(x.toFixed(Math.max(0, Math.min(20, d))));
    return d > 0 ? r.toFixed(Math.min(20, d)).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') : String(Math.round(r));
  }
  function pick(x, table) {
    // table: [[unit, factor], ...] 大きい順
    const a = Math.abs(x);
    for (const [u, f] of table) if (a >= f * 0.9999) return [x / f, u];
    const last = table[table.length - 1];
    return [x / last[1], last[0]];
  }
  const fmtVol = (L, n = 4) => { const [v, u] = pick(L, [['L', 1], ['mL', 1e-3], ['µL', 1e-6]]); return sig(v, n) + ' ' + u; };
  const fmtMass = (g, n = 4) => { const [v, u] = pick(g, [['g', 1], ['mg', 1e-3], ['µg', 1e-6], ['ng', 1e-9]]); return sig(v, n) + ' ' + u; };
  const fmtMolar = (M, n = 4) => { const [v, u] = pick(M, [['M', 1], ['mM', 1e-3], ['µM', 1e-6], ['nM', 1e-9]]); return sig(v, n) + ' ' + u; };
  const fmtMol = (mol, n = 4) => { const [v, u] = pick(mol, [['mol', 1], ['mmol', 1e-3], ['µmol', 1e-6], ['nmol', 1e-9]]); return sig(v, n) + ' ' + u; };
  const fmtMassConc = (gL, n = 4) => { const [v, u] = pick(gL, [['mg/mL', 1], ['µg/mL', 1e-3], ['ng/mL', 1e-6]]); return sig(v, n) + ' ' + u; };
  function fmtConcKind(base, kind, n = 4) { return kind === 'molar' ? fmtMolar(base, n) : fmtMassConc(base, n); }

  // ---------- 1. 秤量値から最終液量 ----------
  function volumeFromMass({ mw, massG, concM, purity = 1 }) {
    pos(mw, '分子量'); pos(massG, '質量'); pos(concM, '目的濃度'); purityOk(purity);
    const mol = massG * purity / mw;
    const volL = mol / concM;
    return {
      volL, mol,
      steps: [
        `物質量 = ${fmtMass(massG)}${purity !== 1 ? ' × 純度 ' + sig(purity * 100, 4) + '%' : ''} ÷ ${sig(mw, 6)} g/mol = ${fmtMol(mol)}`,
        `最終液量 = ${fmtMol(mol)} ÷ ${fmtMolar(concM)} = ${fmtVol(volL)}`,
      ],
    };
  }

  function purityOk(p) { need(Number.isFinite(p) && p > 0 && p <= 1, '純度は 0 より大きく 100% 以下で入力してください'); }

  // ---------- 2. 秤量すべき質量 ----------
  function massFromConc({ mw, concM, volL, purity = 1 }) {
    pos(mw, '分子量'); pos(concM, '目的濃度'); pos(volL, '最終液量'); purityOk(purity);
    const mol = concM * volL;
    const massG = mol * mw / purity;
    return {
      massG, mol,
      steps: [
        `物質量 = ${fmtMolar(concM)} × ${fmtVol(volL)} = ${fmtMol(mol)}`,
        `質量 = ${fmtMol(mol)} × ${sig(mw, 6)} g/mol${purity !== 1 ? ' ÷ 純度 ' + sig(purity * 100, 4) + '%' : ''} = ${fmtMass(massG)}`,
      ],
    };
  }

  /** 実際の秤量値が目標とずれたときの2案 */
  function weighDeviation({ mw, concM, volL, actualMassG, purity = 1 }) {
    pos(actualMassG, '実際の秤量値');
    const mol = actualMassG * purity / mw;
    return {
      adjustedVolL: mol / concM, // (a) 濃度を保って液量を調整
      actualConcM: mol / volL,   // (b) 液量はそのまま、実濃度を記録
    };
  }

  // ---------- 3. 希釈 ----------
  function dilution({ c1, c1Unit, c2, c2Unit, v2L, mw }) {
    pos(c1, '原液濃度'); pos(c2, '目的濃度'); pos(v2L, '最終液量');
    const kind = CONC[c1Unit] && CONC[c1Unit].kind;
    const C1 = concTo(c1, c1Unit, kind, mw);
    const C2 = concTo(c2, c2Unit, kind, mw);
    need(C2 <= C1, '目的濃度が原液濃度より高いため希釈できません');
    const v1L = C2 * v2L / C1;
    const solventL = v2L - v1L;
    const factor = C1 / C2;
    const res = {
      v1L, solventL, factor,
      steps: [
        `希釈倍率 = ${fmtConcKind(C1, kind)} ÷ ${fmtConcKind(C2, kind)} = ${sig(factor, 4)} 倍`,
        `原液量 V1 = C2 × V2 ÷ C1 = ${fmtVol(v2L)} ÷ ${sig(factor, 4)} = ${fmtVol(v1L)}`,
        `溶媒量 = V2 − V1 = ${fmtVol(solventL)}（最終液量 ${fmtVol(v2L)} にメスアップ）`,
      ],
    };
    res.intermediate = suggestIntermediate({ C1, C2, v2L, kind });
    res.roundUp = suggestRoundUp({ v1L, v2L });
    return res;
  }

  /** 分取量が小さい（2 µL 未満）ときの中間希釈案 */
  function suggestIntermediate({ C1, C2, v2L, kind, minL = 2e-6, targetL = 10e-6 }) {
    const v1L = C2 * v2L / C1;
    if (v1L >= minL) return null;
    for (const k of [10, 100, 1000]) {
      const Ci = C1 / k;
      if (Ci < C2) break;
      const v1i = C2 * v2L / Ci;
      if (v1i >= targetL || k === 1000) {
        const stockL = 10e-6; // 中間液は原液 10 µL から作る
        return {
          k, interConc: Ci, interConcText: fmtConcKind(Ci, kind),
          prepStockL: stockL, prepTotalL: stockL * k,
          v1L: v1i, solventL: v2L - v1i,
          text: `原液 ${fmtVol(stockL)} を ${fmtVol(stockL * k)} にして ${k} 倍の中間液（${fmtConcKind(Ci, kind)}）を作り、そこから ${fmtVol(v1i)} を取って ${fmtVol(v2L)} にメスアップ`,
        };
      }
    }
    return null;
  }

  /** 分取量が半端なとき、全量を少し増やして切りのよい分取量にする案 */
  function suggestRoundUp({ v1L, v2L }) {
    const uL = v1L * 1e6;
    if (uL < 1 || uL > 1000) return null;
    const unit = uL < 100 ? 0.5 : 1; // 小さい分取量は 0.5 µL 単位、大きい分取量は 1 µL 単位
    const nice = (x) => Math.abs(x / unit - Math.round(x / unit)) < 1e-6;
    if (nice(uL)) return null;
    const totalUL = v2L * 1e6;
    const step = totalUL <= 10000 ? 100 : 1000; // 全量を 100 µL（10 mL 超は 1 mL）刻みで増やす
    for (let n = 1; n <= 20; n++) {
      const t = Math.round(totalUL / step) * step + n * step;
      if (t <= totalUL) continue;
      const v = uL * t / totalUL;
      if (nice(v)) return { totalL: t * 1e-6, v1L: v * 1e-6, solventL: (t - v) * 1e-6, text: `全量を ${fmtVol(t * 1e-6)} にすると原液 ${fmtVol(v * 1e-6)} + 溶媒 ${fmtVol((t - v) * 1e-6)}` };
    }
    return null;
  }

  // ---------- 4. 多成分混合 ----------
  function mix({ totalL, components }) {
    pos(totalL, '全量');
    need(components.length > 0, '成分を1つ以上入力してください');
    let sum = 0;
    const rows = components.map((c, i) => {
      const label = c.name || `成分${i + 1}`;
      pos(c.stock, label + ' の原液濃度'); pos(c.final, label + ' の終濃度');
      const kind = CONC[c.stockUnit] && CONC[c.stockUnit].kind;
      const S = concTo(c.stock, c.stockUnit, kind, c.mw);
      const F = concTo(c.final, c.finalUnit, kind, c.mw);
      need(F <= S, label + ' の終濃度が原液濃度より高くなっています');
      const vL = F * totalL / S;
      sum += vL;
      return { name: label, vL, factor: S / F, text: `${label}: ${fmtVol(totalL)} ÷ ${sig(S / F, 4)} 倍 = ${fmtVol(vL)}` };
    });
    const solventL = totalL - sum;
    need(solventL >= 0, '添加量の合計が全量を超えています');
    return { rows, sumL: sum, solventL, steps: rows.map((r) => r.text).concat([`溶媒 = ${fmtVol(totalL)} − ${fmtVol(sum)} = ${fmtVol(solventL)}`]) };
  }

  // ---------- 6. 元素（ホウ素など）濃度指定の調製 ----------
  function elementPrep({ elemMgL, volL, mw, nAtoms, atomicMass = ATOMIC_MASS.B, purity = 1 }) {
    pos(elemMgL, '元素濃度'); pos(volL, '液量'); pos(mw, '分子量'); pos(nAtoms, '原子数'); pos(atomicMass, '原子量'); purityOk(purity);
    const elemMg = elemMgL * volL;
    const elemMmol = elemMg / atomicMass;
    const saltMmol = elemMmol / nAtoms;
    const massMg = saltMmol * mw / purity;
    return {
      massG: massMg * 1e-3, saltMolarM: saltMmol * 1e-3 / volL,
      steps: [
        `元素の質量 = ${sig(elemMgL, 4)} mg/L × ${fmtVol(volL)} = ${fmtMass(elemMg * 1e-3)}`,
        `元素の物質量 = ${fmtMass(elemMg * 1e-3)} ÷ ${atomicMass} = ${fmtMol(elemMmol * 1e-3)}`,
        `塩の物質量 = ${fmtMol(elemMmol * 1e-3)} ÷ ${nAtoms} 原子 = ${fmtMol(saltMmol * 1e-3)}（塩として ${fmtMolar(saltMmol * 1e-3 / volL)}）`,
        `塩の質量 = ${fmtMol(saltMmol * 1e-3)} × ${sig(mw, 6)} g/mol${purity !== 1 ? ' ÷ 純度' : ''} = ${fmtMass(massMg * 1e-3)}`,
      ],
    };
  }

  // ---------- 7. 参照値からの換算 ----------
  function fromReference({ refMassG, refVolL, refConcM, newMassG, targetConcM }) {
    pos(refMassG, '参照の質量'); pos(refVolL, '参照の液量'); pos(refConcM, '参照の濃度'); pos(newMassG, '新しい質量');
    const target = targetConcM == null || !(targetConcM > 0) ? refConcM : targetConcM;
    const volL = refVolL * (newMassG / refMassG) * (refConcM / target);
    const impliedMw = refMassG / (refConcM * refVolL);
    return {
      volL, impliedMw, targetConcM: target,
      steps: [
        `質量比 = ${fmtMass(newMassG)} ÷ ${fmtMass(refMassG)} = ${sig(newMassG / refMassG, 5)}`,
        `濃度比 = ${fmtMolar(refConcM)} ÷ ${fmtMolar(target)} = ${sig(refConcM / target, 5)}`,
        `液量 = ${fmtVol(refVolL)} × ${sig(newMassG / refMassG, 5)} × ${sig(refConcM / target, 5)} = ${fmtVol(volL)}`,
        `（参照値から逆算した見かけの分子量 = ${sig(impliedMw, 5)} g/mol）`,
      ],
    };
  }

  // ---------- 8. Stewart 法 ----------
  function linreg(xs, ys) {
    need(xs.length === ys.length && xs.length >= 2, '検量線には2点以上が必要です');
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; }
    need(sxx > 0, '検量線の濃度がすべて同じです');
    const slope = sxy / sxx;
    const intercept = my - slope * mx;
    const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
    return { slope, intercept, r2 };
  }

  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

  /**
   * A488 → クロロホルム中のリン脂質濃度 (µg/mL) → 試料中の脂質濃度 (mM)
   * absorbances: 同じ試料の測定値（複数なら平均）
   * range: 検量線の濃度範囲 [min, max] µg/mL（範囲外なら警告）
   */
  function stewart({ absorbances, slope, intercept, sampleUL, chcl3ML, mw, range }) {
    const A = absorbances.filter((x) => Number.isFinite(x));
    need(A.length > 0, 'A488 を入力してください');
    need(Number.isFinite(slope) && slope !== 0, '傾きを入力してください');
    need(Number.isFinite(intercept), '切片を入力してください');
    pos(sampleUL, '試料量'); pos(chcl3ML, 'クロロホルム量'); pos(mw, '分子量');
    const a = mean(A);
    const cUgML = (a - intercept) / slope;
    const totalUg = cUgML * chcl3ML;
    const umol = totalUg / mw;
    const mM = umol / sampleUL * 1000;
    const warnings = [];
    if (A.length > 1) {
      const sd = Math.sqrt(A.reduce((s, x) => s + (x - a) ** 2, 0) / (A.length - 1));
      if (a > 0 && sd / a > 0.1) warnings.push(`測定値のばらつきが大きめです（CV ${sig(sd / a * 100, 3)}%）`);
    }
    if (cUgML <= 0) warnings.push('逆算濃度が0以下です。吸光度が検量線の切片より低くなっています');
    if (range && (cUgML < range[0] || cUgML > range[1])) warnings.push(`逆算濃度 ${sig(cUgML, 3)} µg/mL は検量線の範囲（${range[0]}〜${range[1]} µg/mL）の外です`);
    return {
      mM, meanA: a, cUgML, totalUg, umol, warnings,
      steps: [
        (A.length > 1 ? `A488 平均 = ${sig(a, 4)}（${A.length} 点）` : `A488 = ${sig(a, 4)}`),
        `クロロホルム中の濃度 = (${sig(a, 4)} − ${sig(intercept, 5)}) ÷ ${sig(slope, 5)} = ${sig(cUgML, 4)} µg/mL`,
        `リン脂質総量 = ${sig(cUgML, 4)} µg/mL × ${sig(chcl3ML, 4)} mL = ${sig(totalUg, 4)} µg`,
        `物質量 = ${sig(totalUg, 4)} µg ÷ ${sig(mw, 5)} g/mol = ${fmtMol(umol * 1e-6)}`,
        `試料中の濃度 = ${fmtMol(umol * 1e-6)} ÷ ${sig(sampleUL, 4)} µL = ${sig(mM, 4)} mM`,
      ],
    };
  }

  // ---------- 9. 質量%・w/v%・ppm ----------
  // type: 'w/w' (%, 溶液質量 g), 'w/v' (%, 溶液 mL), 'v/v' (%, 溶液 mL), 'ppm-wv' (mg/L, 溶液 L), 'ppm-ww' (mg/kg, 溶液 g)
  const PCT = {
    'w/w': { label: '質量パーセント濃度 % (w/w)', total: 'g', solute: 'g', perTotal: 1 / 100 },
    'w/v': { label: 'w/v %（g / 100 mL）', total: 'mL', solute: 'g', perTotal: 1 / 100 },
    'v/v': { label: 'v/v %（mL / 100 mL）', total: 'mL', solute: 'mL', perTotal: 1 / 100 },
    'ppm-wv': { label: 'ppm（mg/L, 水溶液）', total: 'mL', solute: 'mg', perTotal: 1 / 1000 },
    'ppm-ww': { label: 'ppm（mg/kg, w/w）', total: 'g', solute: 'mg', perTotal: 1 / 1000 },
  };
  /** 目的濃度と全量 → 溶質量（solute の単位は PCT[type].solute） */
  function percentPrep({ type, value, total, purity = 1 }) {
    const t = PCT[type]; need(t, '濃度の種類が不正です');
    pos(value, '目的濃度'); pos(total, '全量'); purityOk(purity);
    if (type === 'w/w' || type === 'v/v') need(value < 100, '% は 100 未満で入力してください');
    const solute = value * total * t.perTotal / purity;
    const steps = [`溶質 = ${sig(value, 4)} × ${sig(total, 5)} ${t.total} × ${t.perTotal === 0.01 ? '1/100' : '1/1000'}${purity !== 1 ? ' ÷ 純度' : ''} = ${sig(solute, 4)} ${t.solute}`];
    let solvent = null;
    if (type === 'w/w') { solvent = total - solute * purity; steps.push(`溶媒 = ${sig(total, 5)} g − ${sig(solute * purity, 4)} g = ${sig(solvent, 4)} g（質量で量り取る）`); }
    else if (type === 'ppm-ww') { solvent = total - solute / 1000; steps.push(`溶媒 = ${sig(total, 5)} g − ${sig(solute / 1000, 4)} g = ${sig(solvent, 4)} g`); }
    else steps.push(`溶質を溶かして全量 ${sig(total, 5)} mL にメスアップ`);
    return { solute, soluteUnit: t.solute, solvent, steps };
  }
  /** 溶質量と全量 → 濃度 */
  function percentFromAmounts({ type, solute, total }) {
    const t = PCT[type]; need(t, '濃度の種類が不正です');
    pos(solute, '溶質量'); pos(total, '全量');
    const value = solute / (total * t.perTotal);
    return { value, steps: [`濃度 = ${sig(solute, 4)} ${t.solute} ÷ (${sig(total, 5)} ${t.total} × ${t.perTotal === 0.01 ? '1/100' : '1/1000'}) = ${sig(value, 4)}`] };
  }

  // ---------- 10. 緩衝液（Henderson–Hasselbalch） ----------
  /**
   * mode 'stocks': 酸型・塩基型の原液を混ぜる（stockAcidM, stockBaseM）
   * mode 'solids': 酸型・塩基型の固体を量る（mwAcid, mwBase）
   * mode 'titrate': 酸型だけを量り、強塩基（NaOH など）で pH を合わせる（mwAcid, titrantM）
   */
  function buffer({ pKa, pH, totalM, volL, mode, stockAcidM, stockBaseM, mwAcid, mwBase, titrantM }) {
    need(Number.isFinite(pKa), 'pKa を入力してください');
    need(Number.isFinite(pH), '目的 pH を入力してください');
    pos(totalM, '緩衝液濃度'); pos(volL, '液量');
    const r = Math.pow(10, pH - pKa); // [A-]/[HA]
    const haM = totalM / (1 + r);
    const aM = totalM * r / (1 + r);
    const haMol = haM * volL, aMol = aM * volL;
    const warnings = [];
    if (Math.abs(pH - pKa) > 1) warnings.push('目的 pH が pKa ± 1 の外です。緩衝能が小さくなります');
    const steps = [
      `[A⁻]/[HA] = 10^(pH − pKa) = 10^(${sig(pH, 4)} − ${sig(pKa, 4)}) = ${sig(r, 4)}`,
      `酸型 HA = ${fmtMolar(totalM)} ÷ (1 + ${sig(r, 4)}) = ${fmtMolar(haM)}（${fmtMol(haMol)}）`,
      `塩基型 A⁻ = ${fmtMolar(totalM)} − ${fmtMolar(haM)} = ${fmtMolar(aM)}（${fmtMol(aMol)}）`,
    ];
    const out = { ratio: r, haM, aM, haMol, aMol, warnings, steps };
    if (mode === 'stocks') {
      pos(stockAcidM, '酸型原液の濃度'); pos(stockBaseM, '塩基型原液の濃度');
      out.acidVolL = haMol / stockAcidM; out.baseVolL = aMol / stockBaseM;
      out.waterL = volL - out.acidVolL - out.baseVolL;
      need(out.waterL >= -1e-12, '原液が薄すぎて全量に収まりません');
      steps.push(`酸型原液 = ${fmtMol(haMol)} ÷ ${fmtMolar(stockAcidM)} = ${fmtVol(out.acidVolL)}`);
      steps.push(`塩基型原液 = ${fmtMol(aMol)} ÷ ${fmtMolar(stockBaseM)} = ${fmtVol(out.baseVolL)}`);
      steps.push(`水 = ${fmtVol(volL)} − 原液の合計 = ${fmtVol(out.waterL)}`);
    } else if (mode === 'solids') {
      pos(mwAcid, '酸型の分子量'); pos(mwBase, '塩基型の分子量');
      out.acidMassG = haMol * mwAcid; out.baseMassG = aMol * mwBase;
      steps.push(`酸型 = ${fmtMol(haMol)} × ${sig(mwAcid, 6)} = ${fmtMass(out.acidMassG)}`);
      steps.push(`塩基型 = ${fmtMol(aMol)} × ${sig(mwBase, 6)} = ${fmtMass(out.baseMassG)}`);
      steps.push(`両方を溶かして ${fmtVol(volL)} にメスアップ`);
    } else if (mode === 'titrate') {
      pos(mwAcid, '酸型の分子量'); pos(titrantM, '滴定液の濃度');
      const totalMol = totalM * volL;
      out.acidMassG = totalMol * mwAcid; out.titrantVolL = aMol / titrantM;
      steps.push(`酸型（全量） = ${fmtMol(totalMol)} × ${sig(mwAcid, 6)} = ${fmtMass(out.acidMassG)}`);
      steps.push(`強塩基 = ${fmtMol(aMol)} ÷ ${fmtMolar(titrantM)} = ${fmtVol(out.titrantVolL)}（目安。pH メーターで合わせる）`);
      steps.push(`最後に ${fmtVol(volL)} にメスアップ`);
    } else throw new CalcError('調製方法が不正です');
    return out;
  }

  const BUFFERS = [
    { name: '酢酸', pKa: 4.76 },
    { name: 'MES', pKa: 6.10 },
    { name: 'リン酸（H₂PO₄⁻/HPO₄²⁻）', pKa: 7.20 },
    { name: 'HEPES', pKa: 7.48 },
    { name: 'Tris', pKa: 8.07 },
  ];

  const PRESETS = [
    { name: 'Na2B12Br12', mw: 1134.55, note: '無水物', nB: 12 },
    { name: 'Cs2B12Br12', mw: 1354.4, note: '無水物', nB: 12 },
    { name: 'Na2B12H12', mw: 187.8, note: '無水物、B 12原子', nB: 12 },
    { name: 'AgNO3', mw: 169.87, note: '遮光' },
    { name: 'γ-CD', mw: 1297.1, note: '無水物、市販品は含水に注意' },
    { name: 'ブレオマイシン硫酸塩', mw: 1512.6, note: 'A2硫酸塩基準の慣用値' },
    { name: 'BSA', mw: 66430, note: 'A280で実濃度を確認' },
    { name: 'EYPC', mw: 775, note: 'Stewart法で使用した値' },
    { name: 'TMEDA塩酸塩', mw: 189.124, note: '' },
  ];

  const STEWART_DEFAULT = { slope: 3.6882093e-3, intercept: 1.6629921e-2, range: [0, 62.5] };

  return {
    VOL, MASS, CONC, MOLAR_UNITS, ATOMIC_MASS, PCT, BUFFERS, PRESETS, STEWART_DEFAULT, CalcError,
    vol, mass, concTo, convertConc, sig, fmtVol, fmtMass, fmtMolar, fmtMol, fmtMassConc,
    volumeFromMass, massFromConc, weighDeviation, dilution, suggestIntermediate, suggestRoundUp,
    mix, elementPrep, fromReference, linreg, stewart, percentPrep, percentFromAmounts, buffer,
  };
});
