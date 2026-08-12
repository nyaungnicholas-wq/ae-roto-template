const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SCRIPT_PATH = process.argv[2] || path.resolve(__dirname, 'Build_Roto_Template.jsx');

// Live handle to the current mock DOM's constructors (see createMockDOM).
// Each createMockDOM() call defines fresh classes; these forward `instanceof`
// to whichever set is currently active.
const Ctor = {};
function forward(key) {
  const f = function (...args) { return new Ctor[key](...args); };
  Object.defineProperty(f, Symbol.hasInstance, { value: (x) => x instanceof Ctor[key] });
  return f;
}
const CompItem = forward('CompItem');
const FolderItem = forward('FolderItem');
const FootageItem = forward('FootageItem');

// Items are cyclic (parentFolder <-> children); never JSON them in a message.
function describe(v) {
  if (v && typeof v === 'object') return v.name ? `<${v.constructor.name} ${v.name}>` : '<object>';
  return String(v);
}

// Module scope so the assertions can reference it, not just the sandbox.
const BlendingMode = Object.freeze({
  NORMAL: 'NORMAL',
  ALPHA_ADD: 'ALPHA_ADD',
  STENCIL_ALPHA: 'STENCIL_ALPHA',
  SILHOUETTE_ALPHA: 'SILHOUETTE_ALPHA',
  DIFFERENCE: 'DIFFERENCE',
  MULTIPLY: 'MULTIPLY',
  SCREEN: 'SCREEN',
  ADD: 'ADD',
  OVERLAY: 'OVERLAY'
});

function createMockDOM() {
  const allItems = [];
  const alerts = [];
  const undoGroups = { begin: [], end: [] };
  const callOrder = [];

  function registerItem(item) {
    allItems.push(item);
    return item;
  }

  function unregisterItem(item) {
    const idx = allItems.indexOf(item);
    if (idx !== -1) allItems.splice(idx, 1);
  }

  class MockItem {
    constructor(name) {
      this.name = name;
      this.parentFolder = null;
    }
    setParentFolder(folder) {
      if (this.parentFolder === folder) return;
      if (this.parentFolder && this.parentFolder.children) {
        const idx = this.parentFolder.children.indexOf(this);
        if (idx !== -1) this.parentFolder.children.splice(idx, 1);
      }
      this.parentFolder = folder;
      if (folder && folder.children) folder.children.push(this);
    }
  }

  class FolderItem extends MockItem {
    constructor(name) {
      super(name);
      this.children = [];
    }
    get numItems() { return this.children.length; }
    item(i) { return this.children[i - 1]; }
    // AE exposes an ItemCollection here, but a Collection has NO .item() method --
    // it is 1-based bracket access only. Iterating a folder goes through
    // FolderItem.numItems / FolderItem.item(i). Verified against AE 2026.
    get items() {
      const self = this;
      return {
        get length() { return self.children.length; },
        addFolder: (name) => self.folders.addFolder(name),
        addComp: (name, w, h, par, dur, fps) => {
          const c = new CompItem(name, w, h, par, dur, fps);
          c.containingProject = self.containingProject;
          c.setParentFolder(self);
          return registerItem(c);
        }
      };
    }
    get folders() {
      return {
        addFolder: (name) => {
          const f = new FolderItem(name);
          f.setParentFolder(this);
          return registerItem(f);
        }
      };
    }
  }

  class FootageItem extends MockItem {
    constructor(name, width, height, color) {
      super(name);
      this.width = width;
      this.height = height;
      this.mainSource = { color };
    }
  }

  class MockLayer {
    constructor(name, containingComp, source) {
      this.name = name;
      this.index = 0;
      this.containingComp = containingComp;
      this.source = source;
      this.enabled = true;
      this.guideLayer = false;
      this.adjustmentLayer = false;
      this.label = 0;
      this.blendingMode = BlendingMode.NORMAL;
      this.nullLayer = false;
      this.text = undefined;
      this._effects = [];
    }
    property(x) {
      if (x === 'ADBE Effect Parade' || x === 'Effects') {
        const effects = this._effects;
        return {
          addProperty: (matchName) => {
            const entry = { matchName, name: matchName };
            effects.push(entry);
            return {
              get name() { return entry.name; },
              set name(v) { entry.name = v; },
              get numProperties() { return effects.length; },
              property: (i) => effects[i - 1]
            };
          },
          get numProperties() { return effects.length; },
          property: (i) => effects[i - 1]
        };
      }
      return undefined;
    }
    _reindex() {
      if (this.containingComp && this.containingComp.layers) {
        this.containingComp.layers._reindex();
      }
    }
    moveToBeginning() {
      const layers = this.containingComp.layers._layers;
      const idx = layers.indexOf(this);
      if (idx > 0) {
        layers.splice(idx, 1);
        layers.unshift(this);
        this._reindex();
      }
    }
    moveToEnd() {
      const layers = this.containingComp.layers._layers;
      const idx = layers.indexOf(this);
      if (idx !== -1 && idx < layers.length - 1) {
        layers.splice(idx, 1);
        layers.push(this);
        this._reindex();
      }
    }
    moveAfter(other) {
      const layers = this.containingComp.layers._layers;
      const idx = layers.indexOf(this);
      const otherIdx = layers.indexOf(other);
      if (idx !== -1 && otherIdx !== -1 && idx !== otherIdx + 1) {
        layers.splice(idx, 1);
        layers.splice(otherIdx + 1, 0, this);
        this._reindex();
      }
    }
    moveBefore(other) {
      const layers = this.containingComp.layers._layers;
      const idx = layers.indexOf(this);
      const otherIdx = layers.indexOf(other);
      if (idx !== -1 && otherIdx !== -1 && idx !== otherIdx - 1) {
        layers.splice(idx, 1);
        layers.splice(otherIdx, 0, this);
        this._reindex();
      }
    }
  }

  class MockLayerCollection {
    constructor(comp) {
      this._comp = comp;
      this._layers = [];
    }
    get length() { return this._layers.length; }
    get numLayers() { return this._layers.length; }
    layer(i) { return this._layers[i - 1]; }
    byName(name) { return this._layers.find(l => l.name === name); }
    _reindex() {
      this._layers.forEach((l, i) => { l.index = i + 1; });
    }
    add(sourceItem) {
      const layer = new MockLayer(sourceItem.name || 'Layer', this._comp, sourceItem);
      this._layers.unshift(layer);
      this._reindex();
      return layer;
    }
    addSolid(color, name, w, h, par, duration) {
      let solidsFolder = this._comp.containingProject._solidsFolder;
      if (!solidsFolder) {
        solidsFolder = new FolderItem('Solids');
        solidsFolder.setParentFolder(this._comp.containingProject.rootFolder);
        registerItem(solidsFolder);
        this._comp.containingProject._solidsFolder = solidsFolder;
      }
      const footage = new FootageItem(name, w, h, color);
      footage.setParentFolder(solidsFolder);
      registerItem(footage);
      const layer = new MockLayer(name, this._comp, footage);
      this._layers.unshift(layer);
      this._reindex();
      return layer;
    }
    addNull(duration) {
      const layer = new MockLayer('Null 1', this._comp, null);
      layer.nullLayer = true;
      this._layers.unshift(layer);
      this._reindex();
      return layer;
    }
    addText(str) {
      const layer = new MockLayer(str.slice(0, 30), this._comp, null);
      layer.text = str;
      this._layers.unshift(layer);
      this._reindex();
      return layer;
    }
  }

  class CompItem extends MockItem {
    constructor(name, width, height, pixelAspect, duration, frameRate) {
      super(name);
      this.width = width;
      this.height = height;
      this.pixelAspect = pixelAspect;
      this.duration = duration;
      this.frameRate = frameRate;
      this.layers = new MockLayerCollection(this);
      this._opened = false;
    }
    get numLayers() { return this.layers.length; }
    layer(i) { return this.layers.layer(i); }
    openInViewer() { this._opened = true; }
  }

  function Project() {}
  Project.prototype = {};

  // Publish this instance's constructors to module scope so the assertions below
  // can `instanceof` items the sandbox created. Rebound on every createMockDOM().
  Ctor.CompItem = CompItem;
  Ctor.FolderItem = FolderItem;
  Ctor.FootageItem = FootageItem;
  Ctor.MockLayer = MockLayer;

  const rootFolder = new FolderItem('Root');
  registerItem(rootFolder);

  const project = {
    rootFolder,
    activeItem: null,
    bitsPerChannel: 8,
    get numItems() { return allItems.length; },
    item(i) { return allItems[i - 1]; },
    file: null,
    _solidsFolder: null,
    items: {
      addComp: (name, w, h, par, dur, fps) => {
        const comp = new CompItem(name, w, h, par, dur, fps);
        comp.containingProject = project;
        comp.setParentFolder(rootFolder);
        return registerItem(comp);
      },
      addFolder: (name) => {
        const f = new FolderItem(name);
        f.setParentFolder(rootFolder);
        return registerItem(f);
      },
      addSolid: (color, name, w, h, par) => {
        let solidsFolder = project._solidsFolder;
        if (!solidsFolder) {
          solidsFolder = new FolderItem('Solids');
          solidsFolder.setParentFolder(rootFolder);
          registerItem(solidsFolder);
          project._solidsFolder = solidsFolder;
        }
        const footage = new FootageItem(name, w, h, color);
        footage.setParentFolder(solidsFolder);
        registerItem(footage);
        return footage;
      },
      get length() { return allItems.length; }
    }
  };
  Object.setPrototypeOf(project, Project.prototype);

  const app = {
    project,
    beginUndoGroup: (name) => {
      callOrder.push({ type: 'beginUndoGroup', name });
      undoGroups.begin.push(name);
    },
    endUndoGroup: () => {
      callOrder.push({ type: 'endUndoGroup' });
      undoGroups.end.push(true);
    }
  };

  const sandbox = {
    app,
    Project,
    CompItem,
    FolderItem,
    FootageItem,
    AVLayer: MockLayer,
    BlendingMode,
    prompt: (msg, def) => {
      callOrder.push({ type: 'prompt', msg });
      return sandbox._promptValue ?? def ?? 'SH010';
    },
    alert: (msg) => { alerts.push(msg); callOrder.push({ type: 'alert', msg }); },
    File: function() {},
    parseFloat,
    Math,
    console: { log: () => {}, warn: () => {}, error: () => {} }
  };

  return { sandbox, alerts, undoGroups, callOrder, allItems, rootFolder, project, app };
}

function runScript({ promptValue, activeItem, bitsPerChannel = 8, preSeed } = {}) {
  const { sandbox, alerts, undoGroups, callOrder, allItems, rootFolder, project, app } = createMockDOM();
  sandbox._promptValue = promptValue;
  // Build the active comp inside THIS realm. A CompItem constructed by the caller
  // belongs to a previous createMockDOM() and would fail the sandbox's instanceof.
  if (activeItem) {
    const s = activeItem;
    const c = new Ctor.CompItem(s.name, s.width, s.height, s.pixelAspect, s.duration, s.frameRate);
    c.containingProject = project;
    project.activeItem = c;
  }
  project.bitsPerChannel = bitsPerChannel;

  if (preSeed) preSeed(app);

  const source = fs.readFileSync(SCRIPT_PATH, 'utf-8');
  let error = null;
  try {
    vm.runInNewContext(source, sandbox, { filename: 'Build_Roto_Template.jsx', displayErrors: true });
  } catch (e) {
    error = e;
  }
  return { app, alerts, undoGroups, error, callOrder, allItems, rootFolder, project };
}

function findFolder(app, name) {
  const results = [];
  function walk(folder) {
    if (folder.name === name) results.push(folder);
    if (folder.children) folder.children.forEach(walk);
  }
  walk(app.project.rootFolder);
  return results;
}

function findComp(app, name) {
  return app.project.item(1) && allItems.find(i => i instanceof CompItem && i.name === name);
  function allItems() { return app.project.item(1); }
}
function findComp(app, name) {
  for (let i = 1; i <= app.project.numItems; i++) {
    const item = app.project.item(i);
    if (item instanceof CompItem && item.name === name) return item;
  }
  return null;
}

function layerNames(comp) {
  return comp.layers._layers.map(l => l.name);
}

function runTests() {
  const results = [];

  function test(name, fn) {
    try {
      fn();
      results.push({ name, pass: true });
      console.log(`PASS ${name}`);
    } catch (e) {
      results.push({ name, pass: false, reason: e.message });
      console.log(`FAIL ${name}: ${e.message}`);
    }
  }

  function assertEqual(actual, expected, msg) {
    const norm = (v) => Array.isArray(v) ? v.map(describe).join(', ') : describe(v);
    if (norm(actual) !== norm(expected)) {
      throw new Error(`${msg || 'Assertion failed'}: expected ${norm(expected)}, got ${norm(actual)}`);
    }
  }

  function assertTrue(cond, msg) { if (!cond) throw new Error(msg || 'Expected true'); }
  function assertFalse(cond, msg) { if (cond) throw new Error(msg || 'Expected false'); }

  // T01
  test('T01 folders', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const roto = findFolder(app, 'SH010_ROTO')[0];
    assertTrue(roto, 'SH010_ROTO folder missing');
    const sub = ['00_FOOTAGE', '01_COMPS', '02_TRACK', '03_BAKED', '99_SOLIDS'].map(n => findFolder(app, n).find(f => f.parentFolder === roto));
    sub.forEach((f, i) => assertTrue(f, `Missing subfolder ${['00_FOOTAGE','01_COMPS','02_TRACK','03_BAKED','99_SOLIDS'][i]}`));
    const footage = findFolder(app, '00_FOOTAGE').find(f => f.parentFolder === roto);
    const plates = ['PLATES', 'REFERENCE', 'ELEMENTS'].map(n => findFolder(app, n).find(f => f.parentFolder === footage));
    plates.forEach((f, i) => assertTrue(f, `Missing PLATES subfolder ${['PLATES','REFERENCE','ELEMENTS'][i]}`));
  });

  // T02
  test('T02 comps exist', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const compsFolder = findFolder(app, '01_COMPS').find(f => f.parentFolder && f.parentFolder.name === 'SH010_ROTO');
    const trackFolder = findFolder(app, '02_TRACK').find(f => f.parentFolder && f.parentFolder.name === 'SH010_ROTO');
    const compNames = ['SH010_SOURCE','SH010_PREP','SH010_PREP_CLEAN','SH010_GARBAGE','SH010_ROTO_CORE','SH010_ROTO_EDGE','SH010_PROBLEM','SH010_ROTO_MASTER','SH010_QC','SH010_COMP'];
    compNames.forEach(n => {
      const c = findComp(app, n);
      assertTrue(c, `Missing comp ${n}`);
      assertEqual(c.parentFolder, compsFolder, `${n} not parented to 01_COMPS`);
    });
    const trackComp = findComp(app, 'SH010_TRACK');
    assertTrue(trackComp, 'Missing SH010_TRACK');
    assertEqual(trackComp.parentFolder, trackFolder, 'SH010_TRACK not parented to 02_TRACK');
  });

  // T03
  test('T03 comp specs default', () => {
    const { app } = runScript({ promptValue: 'SH010', activeItem: null });
    for (let i = 1; i <= app.project.numItems; i++) {
      const item = app.project.item(i);
      if (item instanceof CompItem) {
        assertEqual(item.width, 1920, `${item.name} width`);
        assertEqual(item.height, 1080, `${item.name} height`);
        assertEqual(item.pixelAspect, 1.0, `${item.name} pixelAspect`);
        assertEqual(item.frameRate, 24, `${item.name} frameRate`);
        assertEqual(item.duration, 5, `${item.name} duration`);
      }
    }
  });

  // T04
  test('T04 PAR INHERITANCE', () => {
    const spec = { name: 'Active', width: 2048, height: 858, pixelAspect: 2.0, duration: 7.5, frameRate: 23.976 };
    const { app } = runScript({ promptValue: 'SH010', activeItem: spec });
    for (let i = 1; i <= app.project.numItems; i++) {
      const item = app.project.item(i);
      if (item instanceof CompItem && item !== app.project.activeItem) {
        assertEqual(item.width, 2048, `${item.name} width`);
        assertEqual(item.height, 858, `${item.name} height`);
        assertEqual(item.pixelAspect, 2.0, `${item.name} pixelAspect must be read from the active comp, not hardcoded`);
        assertEqual(item.frameRate, 23.976, `${item.name} frameRate`);
        assertEqual(item.duration, 7.5, `${item.name} duration`);
      }
    }
  });

  // T05
  test('T05 master merge order', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const master = findComp(app, 'SH010_ROTO_MASTER');
    assertTrue(master, 'SH010_ROTO_MASTER missing');
    assertEqual(layerNames(master), ['README','GARBAGE_DOWN','PROBLEM_FIX','ROTO_EDGE','ROTO_CORE']);
  });

  // T06
  test('T06 merge operators', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const master = findComp(app, 'SH010_ROTO_MASTER');
    const byName = n => master.layers.byName(n);
    assertEqual(byName('GARBAGE_DOWN').blendingMode, BlendingMode.STENCIL_ALPHA);
    assertEqual(byName('ROTO_EDGE').blendingMode, BlendingMode.ALPHA_ADD);
    assertEqual(byName('PROBLEM_FIX').blendingMode, BlendingMode.ALPHA_ADD);
    assertEqual(byName('ROTO_CORE').blendingMode, BlendingMode.NORMAL);
  });

  // T07
  test('T07 NO BLACK FRAME', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const comp = findComp(app, 'SH010_COMP');
    const pattern = /FOREGROUND_PARTICLES|GRAPHICS_BEHIND|PARTICLES_BEHIND|SHADOW_PASS|LIGHT_WRAP|LENS|GRAIN|GRADE/;
    const offenders = comp.layers._layers.filter(l => pattern.test(l.name) && l.enabled);
    if (offenders.length) {
      throw new Error(offenders.map(l => `${l.name}: opaque placeholder left enabled would render a black frame`).join('; '));
    }
  });

  // T08
  test('T08 background', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const comp = findComp(app, 'SH010_COMP');
    const bottom = comp.layers._layers[comp.layers._layers.length - 1];
    assertEqual(bottom.name, 'BACKGROUND');
    assertTrue(bottom.enabled);
    assertTrue(bottom.source instanceof FootageItem, 'BACKGROUND source must be FootageItem (solid)');
  });

  // T09
  test('T09 subject present', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const comp = findComp(app, 'SH010_COMP');
    const master = findComp(app, 'SH010_ROTO_MASTER');
    const layer = comp.layers.byName('ROTO_SUBJECT');
    assertTrue(layer, 'ROTO_SUBJECT layer missing');
    assertTrue(layer.enabled);
    assertEqual(layer.source, master);
  });

  // T10
  test('T10 no double nesting', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const comp = findComp(app, 'SH010_COMP');
    const core = findComp(app, 'SH010_ROTO_CORE');
    let count = 0;
    comp.layers._layers.forEach(l => { if (l.source === core) count++; });
    if (count > 0) throw new Error('ROTO_CORE must be composited once, through ROTO_MASTER');
  });

  // T11
  test('T11 readme guides', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    for (let i = 1; i <= app.project.numItems; i++) {
      const item = app.project.item(i);
      if (item instanceof CompItem) {
        item.layers._layers.forEach(l => {
          if (l.name === 'README') assertTrue(l.guideLayer, `README layer in ${item.name} must be guideLayer`);
        });
      }
    }
  });

  // T12
  test('T12 placeholders safe', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const source = findComp(app, 'SH010_SOURCE');
    source.layers._layers.forEach(l => {
      if (/PLACEHOLDER/.test(l.name)) {
        assertTrue(l.guideLayer || !l.enabled, `PLACEHOLDER layer ${l.name} must be guideLayer or disabled`);
      }
    });
  });

  // T13
  test('T13 QC comp', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const qc = findComp(app, 'SH010_QC');
    const names = ['QC_BG_RED','QC_BG_WHITE','QC_BG_BLACK','QC_BG_GREY50'];
    names.forEach(n => {
      const l = qc.layers.byName(n);
      assertTrue(l, `Missing QC layer ${n}`);
    });
    assertFalse(qc.layers.byName('QC_BG_RED').enabled);
    assertFalse(qc.layers.byName('QC_BG_WHITE').enabled);
    assertFalse(qc.layers.byName('QC_BG_BLACK').enabled);
    assertTrue(qc.layers.byName('QC_BG_GREY50').enabled);
    const diffLayer = qc.layers._layers.find(l => l.blendingMode === BlendingMode.DIFFERENCE);
    assertTrue(diffLayer, 'Missing DIFFERENCE blendingMode layer');
    assertFalse(diffLayer.enabled);
  });

  // T14
  test('T14 solids contained', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    let found = 0;
    for (let i = 1; i <= app.project.numItems; i++) {
      const item = app.project.item(i);
      if (!(item instanceof FootageItem)) continue;
      found++;
      assertEqual(item.parentFolder && item.parentFolder.name, '99_SOLIDS',
        `solid "${item.name}" must be moved into the template's 99_SOLIDS folder`);
    }
    assertTrue(found > 0, 'no solid footage items were created — check is vacuous');
  });

  // T21 - README layers must carry real instructions, not stubs.
  test('T21 readme content', () => {
    const { app } = runScript({ promptValue: 'SH010' });
    const core = findComp(app, 'SH010_ROTO_CORE');
    const qc = findComp(app, 'SH010_QC');
    const textOf = (comp) => {
      const l = comp.layers.byName('README');
      assertTrue(!!l && typeof l.text === 'string', `${comp.name} has no README text`);
      return l.text;
    };
    const coreTxt = textOf(core);
    const qcTxt = textOf(qc);

    for (const [name, txt] of [['ROTO_CORE', coreTxt], ['QC', qcTxt]]) {
      assertTrue(!/\[INSERT|TODO|TBD|XXX/i.test(txt),
        `${name} README still contains an unfilled placeholder`);
      assertTrue(txt.split('\r').length >= 10,
        `${name} README must be a multi-line block joined with \\r (AE ignores \\n)`);
      assertTrue(!txt.includes('\n'),
        `${name} README uses \\n; AE text layers break lines on \\r only`);
    }
    // The confirmed 3.9 baselines must actually be present.
    for (const v of ['1.0 px', '15', '-3 %', '20 %', 'OFF', '2.0']) {
      assertTrue(coreTxt.includes(v), `ROTO_CORE README missing baseline value "${v}"`);
    }
    assertTrue(/not scripted|NOT scripted/.test(qcTxt) && qcTxt.includes('Input Black 250'),
      'QC README must explain the manual channel-to-Alpha check');
  });

  // T22 - the retrofit scripts carry their own copy of the README text so each
  // file stays self-contained and emailable. That duplication is only safe if
  // drift is impossible to ship, so compare them literally.
  test('T22 retrofit scripts match the builder', () => {
    const read = (f) => {
      const p = path.resolve(__dirname, f);
      assertTrue(fs.existsSync(p), `missing file: ${f}`);
      return fs.readFileSync(p, 'utf-8');
    };
    // Pull the string literals out of the array that contains `marker`.
    // The marker also appears in each retrofit's idempotency guard, so try every
    // occurrence and keep the first that yields a real multi-line array literal.
    const extract = (src, marker) => {
      let at = src.indexOf(marker);
      while (at !== -1) {
        const open = src.lastIndexOf('[', at);
        const close = src.indexOf('].join(', at);
        if (open !== -1 && close !== -1 && close > open) {
          const out = [];
          const re = /"((?:[^"\\]|\\.)*)"/g;
          let m;
          while ((m = re.exec(src.slice(open + 1, close))) !== null) out.push(m[1]);
          if (out.length >= 10) return out;
        }
        at = src.indexOf(marker, at + 1);
      }
      return null;
    };

    const builder = read('Build_Roto_Template.jsx');
    const pairs = [
      ['ROTO CORE - MANUAL STEP', 'Retrofit_Readme_RotoCore.jsx'],
      ['QC - MANUAL STEP', 'Retrofit_Readme_QC.jsx']
    ];
    for (const [marker, file] of pairs) {
      const a = extract(builder, marker);
      const b = extract(read(file), marker);
      assertTrue(a && a.length >= 10, `could not extract "${marker}" block from the builder`);
      assertTrue(b && b.length >= 10, `could not extract "${marker}" block from ${file}`);
      assertEqual(b.length, a.length, `${file} has ${b.length} README lines, builder has ${a.length} — they have drifted`);
      for (let i = 0; i < a.length; i++) {
        assertEqual(b[i], a[i], `${file} line ${i + 1} differs from the builder — README text has drifted`);
      }
    }
  });

  // T23 - the retrofit scripts must meet the same source rules as the builder.
  test('T23 retrofit source hygiene', () => {
    const banned = ['#target', '#include', '=>', 'let ', 'const ', '`', 'JSON.',
      'View Output', 'Alpha Refinement', 'Channel Booleans', 'Show Overlay',
      'Show Frame', 'Search Radius', 'Motion Threshold', 'Motion Damping',
      'Use Alternate Color Estimation'];
    for (const f of ['Retrofit_Readme_RotoCore.jsx', 'Retrofit_Readme_QC.jsx']) {
      const p = path.resolve(__dirname, f);
      assertTrue(fs.existsSync(p), `missing file: ${f}`);
      const src = fs.readFileSync(p, 'utf-8');
      const hits = banned.filter(b => src.includes(b));
      assertEqual(hits.length, 0, `${f} contains banned token(s): ${hits.join(', ')}`);
      // Idempotency guard and undo-group discipline.
      assertTrue(/already present/i.test(src), `${f} has no idempotency guard`);
      assertEqual((src.match(/beginUndoGroup/g) || []).length, 1, `${f} must call beginUndoGroup exactly once`);
      assertEqual((src.match(/endUndoGroup/g) || []).length, 1, `${f} must call endUndoGroup exactly once`);
    }
  });

  // T15
  test('T15 cancel path', () => {
    const { app, error, undoGroups, rootFolder } = runScript({ promptValue: null });
    assertEqual(error, null, 'Cancel should not throw');
    const rotoFolders = findFolder(app, 'SH010_ROTO');
    assertEqual(rotoFolders.length, 0, 'No SH010_ROTO folder should be created on cancel');
    assertTrue(undoGroups.end.length <= undoGroups.begin.length, 'endUndoGroup called more than beginUndoGroup');
  });

  // T16
  test('T16 idempotent', () => {
    const { sandbox } = createMockDOM();
    sandbox._promptValue = 'SH010';
    const source = fs.readFileSync(SCRIPT_PATH, 'utf-8');
    vm.runInNewContext(source, sandbox);
    vm.runInNewContext(source, sandbox);
    const roto = findFolder(sandbox.app, 'SH010_ROTO');
    assertEqual(roto.length, 1, 'Running twice should not duplicate SH010_ROTO folder');
  });

  // T17
  test('T17 name-collision safety', () => {
    const { app } = runScript({
      promptValue: 'SH010',
      preSeed: (app) => {
        const other = new FolderItem('OTHER_SHOT');
        other.setParentFolder(app.project.rootFolder);
        const comp = new CompItem('SH010_COMP', 100, 100, 1, 1, 24);
        comp.setParentFolder(other);
      }
    });
    // The seeded comp is not in the project registry, so check the folder directly:
    // if getOrCreateComp reparented it, OTHER_SHOT would be empty.
    const otherFolder = findFolder(app, 'OTHER_SHOT')[0];
    assertTrue(!!otherFolder, 'OTHER_SHOT folder vanished');
    const kept = otherFolder.children.filter(c => c.name === 'SH010_COMP');
    assertEqual(kept.length, 1, 'getOrCreateComp must be scoped to the target folder, not the whole project (OTHER_SHOT/SH010_COMP was stolen)');
  });

  // T18
  test('T18 source hygiene', () => {
    const source = fs.readFileSync(SCRIPT_PATH, 'utf-8');
    const forbidden = [
      '#target', '#include', '=>', 'let ', 'const ', '`',
      'JSON.', 'View Output', 'Alpha Refinement', 'Channel Booleans',
      'Show Overlay', 'Show Frame', 'Search Radius', 'Motion Threshold',
      'Motion Damping', 'Use Alternate Color Estimation'
    ];
    const hits = forbidden.filter(s => source.includes(s));
    if (hits.length) throw new Error(`Forbidden substrings found: ${hits.join(', ')}`);
  });

  // T19
  test('T19 undo group', () => {
    const { callOrder } = runScript({ promptValue: 'SH010' });
    const begins = callOrder.filter(c => c.type === 'beginUndoGroup');
    const ends = callOrder.filter(c => c.type === 'endUndoGroup');
    assertEqual(begins.length, 1, 'Exactly one beginUndoGroup');
    assertEqual(ends.length, 1, 'Exactly one endUndoGroup');
    const promptIdx = callOrder.findIndex(c => c.type === 'prompt');
    assertTrue(promptIdx !== -1, 'prompt() was never called');
    const beginIdx = callOrder.findIndex(c => c.type === 'beginUndoGroup');
    assertTrue(beginIdx > promptIdx, 'beginUndoGroup must be recorded AFTER prompt was called');
  });

  // T20
  test('T20 bit depth warning', () => {
    const { app, alerts } = runScript({ promptValue: 'SH010', bitsPerChannel: 16 });
    assertEqual(app.project.bitsPerChannel, 16, 'bitsPerChannel must not be mutated');
    const hit = alerts.some(a => a.includes('8') && (a.includes('bpc') || a.includes('bit')));
    assertTrue(hit, 'Alert must warn about 8 bpc/bit depth');
  });

  const failed = results.filter(r => !r.pass);
  if (failed.length) {
    console.log(`\n${failed.length} of ${results.length} checks failed`);
    process.exit(1);
  } else {
    console.log(`\nALL ${results.length} CHECKS PASSED`);
  }
}

if (require.main === module) {
  runTests();
}

module.exports = { runScript, findFolder, findComp, layerNames, BlendingMode, _unused: Object.freeze({
  NORMAL: 'NORMAL', ALPHA_ADD: 'ALPHA_ADD', STENCIL_ALPHA: 'STENCIL_ALPHA',
  SILHOUETTE_ALPHA: 'SILHOUETTE_ALPHA', DIFFERENCE: 'DIFFERENCE',
  MULTIPLY: 'MULTIPLY', SCREEN: 'SCREEN', ADD: 'ADD', OVERLAY: 'OVERLAY'
})};