// 引き継ぎ資料の検算例と追加ケース。実行: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../calc.js');

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: ${actual} (期待値 ${expected} ± ${tol})`);

test('機能1 秤量値から液量: MW 543.508, 3.27 mg, 10 mM → 0.602 mL', () => {
  const r = C.volumeFromMass({ mw: 543.508, massG: 3.27e-3, concM: 10e-3 });
  near(r.volL * 1e3, 0.602, 0.0005, 'mL');
});

test('機能1 Cs2B12Br12, 68.95 mg, 5.0 mM → 10.18 mL', () => {
  const r = C.volumeFromMass({ mw: 1354.4, massG: 68.95e-3, concM: 5e-3 });
  near(r.volL * 1e3, 10.18, 0.005, 'mL');
});

test('機能2 γ-CD, 5 mM, 10 mL → 64.9 mg', () => {
  const r = C.massFromConc({ mw: 1297.1, concM: 5e-3, volL: 10e-3 });
  near(r.massG * 1e3, 64.9, 0.05, 'mg');
});

test('機能2 Na2B12Br12, 100 mM, 10 mL → 1135 mg', () => {
  const r = C.massFromConc({ mw: 1134.55, concM: 0.1, volL: 10e-3 });
  near(r.massG * 1e3, 1135, 0.5, 'mg');
});

test('機能2 純度補正: 純度 98% なら質量は 1/0.98 倍', () => {
  const r = C.massFromConc({ mw: 1297.1, concM: 5e-3, volL: 10e-3, purity: 0.98 });
  near(r.massG * 1e3, 64.855 / 0.98, 0.01, 'mg');
});

test('秤量ずれの2案', () => {
  // 目標 64.9 mg のところ 66.0 mg 量った
  const d = C.weighDeviation({ mw: 1297.1, concM: 5e-3, volL: 10e-3, actualMassG: 66.0e-3 });
  near(d.adjustedVolL * 1e3, 10.177, 0.001, '調整後液量 mL');
  near(d.actualConcM * 1e3, 5.0883, 0.0005, '実濃度 mM');
});

test('機能3 希釈: 25 µM → 5 µM, 2000 µL → 原液 400 µL + 溶媒 1600 µL', () => {
  const r = C.dilution({ c1: 25, c1Unit: 'µM', c2: 5, c2Unit: 'µM', v2L: 2000e-6 });
  near(r.v1L * 1e6, 400, 1e-9, 'V1 µL');
  near(r.solventL * 1e6, 1600, 1e-9, '溶媒 µL');
  assert.equal(r.intermediate, null);
  assert.equal(r.roundUp, null);
});

test('機能3 希釈: 10 mM → 75 µM, 4000 µL → 原液 30 µL + 溶媒 3970 µL', () => {
  const r = C.dilution({ c1: 10, c1Unit: 'mM', c2: 75, c2Unit: 'µM', v2L: 4000e-6 });
  near(r.v1L * 1e6, 30, 1e-9, 'V1 µL');
  near(r.solventL * 1e6, 3970, 1e-9, '溶媒 µL');
});

test('希釈: 目的濃度が原液より高いとエラー', () => {
  assert.throws(() => C.dilution({ c1: 1, c1Unit: 'mM', c2: 2, c2Unit: 'mM', v2L: 1e-3 }), C.CalcError);
});

test('希釈: 分取量が 2 µL 未満なら中間希釈を提案', () => {
  // 10 mM → 1 µM, 1 mL → 原液 0.1 µL
  const r = C.dilution({ c1: 10, c1Unit: 'mM', c2: 1, c2Unit: 'µM', v2L: 1e-3 });
  assert.ok(r.intermediate, '中間希釈案がある');
  assert.equal(r.intermediate.k, 100);
  near(r.intermediate.v1L * 1e6, 10, 1e-9, '中間液からの分取 µL');
});

test('希釈: 半端な分取量なら全量の切り上げ案', () => {
  // 30 µM → 1 µM, 2000 µL → 66.67 µL。全量 2100 µL で 70 µL
  const r = C.dilution({ c1: 30, c1Unit: 'µM', c2: 1, c2Unit: 'µM', v2L: 2000e-6 });
  assert.ok(r.roundUp);
  near(r.roundUp.totalL * 1e6, 2100, 1e-6, '全量 µL');
  near(r.roundUp.v1L * 1e6, 70, 1e-6, '原液 µL');
});

test('希釈: mg/mL と µM の混在は分子量で換算', () => {
  const r = C.dilution({ c1: 10, c1Unit: 'mg/mL', c2: 1, c2Unit: 'µM', v2L: 1e-3, mw: 66430 });
  near(r.v1L * 1e6, 6.643, 1e-9, "V1 µL"); // 1 µM × 66430 g/mol = 0.06643 mg/mL → 1 mL × 0.06643/10
});

test('機能4 多成分混合: 4成分, 全量 10 mL → 100 / 25 / 33.3 / 10 µL, 水 約9.83 mL', () => {
  const r = C.mix({
    totalL: 10e-3,
    components: [
      { name: 'Na2B12Br12', stock: 10, stockUnit: 'mM', final: 100, finalUnit: 'µM' },
      { name: 'HDB', stock: 10, stockUnit: 'mM', final: 25, finalUnit: 'µM' },
      { name: 'BSA', stock: 0.15, stockUnit: 'mM', final: 0.5, finalUnit: 'µM' },
      { name: 'BP', stock: 10, stockUnit: 'mM', final: 10, finalUnit: 'µM' },
    ],
  });
  const uL = r.rows.map((x) => x.vL * 1e6);
  near(uL[0], 100, 1e-9, 'Na2B12Br12');
  near(uL[1], 25, 1e-9, 'HDB');
  near(uL[2], 33.3, 0.05, 'BSA');
  near(uL[3], 10, 1e-9, 'BP');
  near(r.solventL * 1e3, 9.83, 0.005, '水 mL');
});

test('機能5 単位換算: BSA 10 mg/mL → 約151 µM', () => {
  near(C.convertConc(10, 'mg/mL', 'µM', 66430), 150.5, 0.1, 'µM');
});

test('単位換算: 1 % (w/v) = 10 mg/mL = 10000 ppm (mg/L)', () => {
  near(C.convertConc(1, '% (w/v)', 'mg/mL'), 10, 1e-12, 'mg/mL');
  near(C.convertConc(1, '% (w/v)', 'ppm (mg/L)'), 10000, 1e-9, 'ppm');
  near(C.convertConc(250, 'µM', 'mM'), 0.25, 1e-15, 'mM');
});

test('機能6 Na2B12H12, B 10 mg/L, 10 mL → 0.145 mg', () => {
  const r = C.elementPrep({ elemMgL: 10, volL: 10e-3, mw: 187.8, nAtoms: 12 });
  near(r.massG * 1e3, 0.145, 0.0005, 'mg');
});

test('機能7 参照値: 37.42 mg/10 mL = 9.80 mM、35.12 mg を 10 mM に → 9.20 mL', () => {
  const r = C.fromReference({ refMassG: 37.42e-3, refVolL: 10e-3, refConcM: 9.80e-3, newMassG: 35.12e-3, targetConcM: 10e-3 });
  near(r.volL * 1e3, 9.20, 0.005, 'mL');
});

test('機能8 Stewart: A488 0.157, 33.6 µL, CHCl3 2 mL → 2.92 mM', () => {
  const d = C.STEWART_DEFAULT;
  const r = C.stewart({ absorbances: [0.157], slope: d.slope, intercept: d.intercept, sampleUL: 33.6, chcl3ML: 2, mw: 775 });
  near(r.mM, 2.92, 0.005, 'mM');
});

test('機能8 Stewart: A488 0.21, 48 µL, CHCl3 2 mL → 2.82 mM', () => {
  const d = C.STEWART_DEFAULT;
  const r = C.stewart({ absorbances: [0.21], slope: d.slope, intercept: d.intercept, sampleUL: 48, chcl3ML: 2, mw: 775 });
  near(r.mM, 2.82, 0.005, 'mM');
});

test('Stewart 検量線: Stewart_calibration.xlsx の標準7点から傾き・切片・R²を再現', () => {
  const work = 25 * 5 / 2; // 作業溶液 62.5 µg/mL
  const xs = [0, 100, 200, 400, 600, 800, 1000].map((v) => work * v / 1000);
  const ys = [0.04403333365917206, 0.04613333443800608, 0.05276666581630707, 0.08186666915814082,
    0.12849999964237213, 0.20863333344459534, 0.26906666656335193];
  const r = C.linreg(xs, ys);
  near(r.slope, 3.6882093e-3, 1e-9, '傾き');
  near(r.intercept, 1.6629921e-2, 1e-8, '切片');
  near(r.r2, 0.940, 0.0005, 'R²');
});

test('Stewart: 範囲外とばらつきの警告', () => {
  const d = C.STEWART_DEFAULT;
  const r = C.stewart({ absorbances: [0.40, 0.45, 0.46], slope: d.slope, intercept: d.intercept, sampleUL: 140, chcl3ML: 2, mw: 775, range: d.range });
  assert.ok(r.warnings.some((w) => w.includes('範囲')));
});

test('質量%: 5 % (w/w) を 200 g → 溶質 10 g + 溶媒 190 g', () => {
  const r = C.percentPrep({ type: 'w/w', value: 5, total: 200 });
  near(r.solute, 10, 1e-12, 'g');
  near(r.solvent, 190, 1e-12, 'g');
});

test('w/v%: 0.9 % (w/v) を 500 mL → 4.5 g', () => {
  near(C.percentPrep({ type: 'w/v', value: 0.9, total: 500 }).solute, 4.5, 1e-12, 'g');
});

test('ppm: 50 ppm (mg/L) を 250 mL → 12.5 mg', () => {
  near(C.percentPrep({ type: 'ppm-wv', value: 50, total: 250 }).solute, 12.5, 1e-12, 'mg');
});

test('% の逆算: 溶質 3 g / 溶液 60 g → 5 %', () => {
  near(C.percentFromAmounts({ type: 'w/w', solute: 3, total: 60 }).value, 5, 1e-12, '%');
});

test('緩衝液: pH = pKa なら酸型と塩基型が半分ずつ', () => {
  const r = C.buffer({ pKa: 7.2, pH: 7.2, totalM: 0.1, volL: 1, mode: 'stocks', stockAcidM: 1, stockBaseM: 1 });
  near(r.acidVolL, 0.05, 1e-12, '酸型 L');
  near(r.baseVolL, 0.05, 1e-12, '塩基型 L');
  near(r.waterL, 0.9, 1e-12, '水 L');
});

test('緩衝液: 酢酸 pKa 4.76, pH 5.76 → [A-]/[HA] = 10', () => {
  const r = C.buffer({ pKa: 4.76, pH: 5.76, totalM: 0.11, volL: 0.1, mode: 'solids', mwAcid: 60.05, mwBase: 82.03 });
  near(r.ratio, 10, 1e-9, '比');
  near(r.haM, 0.01, 1e-12, 'HA M');
  near(r.baseMassG, 0.1 * 0.1 * 82.03, 1e-9, '酢酸Na g');
});

test('緩衝液: 滴定法の強塩基量', () => {
  // HEPES 50 mM, pH 7.48 (= pKa), 100 mL, 1 M NaOH → 2.5 mL
  const r = C.buffer({ pKa: 7.48, pH: 7.48, totalM: 0.05, volL: 0.1, mode: 'titrate', mwAcid: 238.3, titrantM: 1 });
  near(r.titrantVolL * 1e3, 2.5, 1e-9, 'NaOH mL');
  near(r.acidMassG, 0.05 * 0.1 * 238.3, 1e-9, 'HEPES g');
});

test('表示: 有効数字', () => {
  assert.equal(C.sig(0.60165, 3), '0.602');
  assert.equal(C.fmtVol(10.1801e-3), '10.18 mL');
  assert.equal(C.fmtMass(1.13455), '1.135 g');
});
