const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== undefined && child !== null));
  return node;
};
const get = async (path) => (await fetch(path)).json();
const post = async (path, body) => (await fetch(path, { method: 'POST', body: JSON.stringify(body) })).json();

const WIDTH = 236, HEIGHT = 58, GAP_X = 58, GAP_Y = 14, PAD = 28;
const SHOWN_REPEATS = 3;
const MAX_GHOSTS = 5;

const [functions, calls] = await Promise.all([get('/api/functions'), get('/api/calls')]);
const functionOf = new Map(functions.map((fn) => [fn.id, fn]));
const callsOf = Map.groupBy(calls, ({ caller }) => caller);

const nameOf = (id) => id.split('#').slice(1).join('#').replace(/~\d+$/, '');
const lastPart = (id) => nameOf(id).split('.').at(-1);
const kindOf = (id) => (id.startsWith('mock#') ? 'mock' : id.startsWith('stub#') ? 'stub' : 'code');
const plain = (text) => text.replace(/(\u001b|\\x1B)\[[\d;]*m/g, '');
const oneLine = (text) => plain(text).replace(/\s+/g, ' ').slice(0, 200);
const keyOf = (step) => `${step.id}~~${step.nth}`;

let listing, scenario, changes = [], trace, baseline, nodes = [], events = [], at = 0, timer, expanded = new Set();

const flat = (steps) => steps.flatMap((step) => [step, ...flat(step.steps)]);

const buildNodes = () => {
  nodes = [];
  events = [];
  let row = 0;
  const add = (node, parent, depth) => {
    Object.assign(node, { parent, depth, y: PAD + row * (HEIGHT + GAP_Y), x: PAD + depth * (WIDTH + GAP_X), index: nodes.length });
    nodes.push(node);
    return node;
  };
  const place = (step, parent, depth) => {
    const node = add({ type: 'step', step }, parent, depth);
    node.enter = events.push({ type: 'enter', node });
    const seen = new Map();
    let children = 0;
    const nextRow = () => { if (children > 0) row += 1; children += 1; };
    for (const inner of step.steps) {
      const count = (seen.get(inner.id) ?? 0) + 1;
      seen.set(inner.id, count);
      const group = `${keyOf(step)}>${inner.id}`;
      const total = step.steps.filter(({ id }) => id === inner.id).length;
      if (total > SHOWN_REPEATS + 1 && count > SHOWN_REPEATS && !expanded.has(group)) {
        if (count === SHOWN_REPEATS + 1) { nextRow(); add({ type: 'more', group, text: `${total - SHOWN_REPEATS} more calls to ${lastPart(inner.id)}` }, node, depth + 1); }
        continue;
      }
      nextRow();
      place(inner, node, depth + 1);
    }
    if ($('ghosts').checked && kindOf(step.id) === 'code' && !step.changed) {
      const ran = new Set(step.steps.map(({ id }) => lastPart(id)));
      const deeper = new Set(flat(step.steps).map(({ id }) => id));
      const idle = [...new Set((callsOf.get(step.id) ?? []).map(({ callee }) => callee))].filter((id) => id !== step.id && !deeper.has(id) && !ran.has(lastPart(id)) && !/constructor$|\.[gs]et /.test(id));
      for (const id of idle.slice(0, MAX_GHOSTS)) { nextRow(); add({ type: 'ghost', id }, node, depth + 1); }
    }
    node.leave = events.push({ type: 'leave', node });
  };
  trace.roots.forEach((step, index) => { if (index > 0) row += 1; place(step, undefined, 0); });
};

let settled = new Set();
const settledBeforeChange = (roots) => {
  const done = new Set();
  const visit = (step) => {
    if (step.changed) return true;
    if (step.steps.some(visit)) return true;
    done.add(keyOf(step));
    return false;
  };
  return roots.some(visit) ? done : new Set();
};
const differs = (step) => {
  if (baseline === undefined || settled.has(keyOf(step))) return false;
  const before = baseline.get(keyOf(step));
  return before === undefined || before.value !== step.value || before.outcome !== step.outcome;
};

const drawStage = () => {
  const canvas = $('canvas');
  if (nodes.length === 0) {
    canvas.replaceChildren(el('pre', { style: 'margin:28px', textContent: trace?.value || 'This run called no function of your code.' }));
    return;
  }
  const width = Math.max(...nodes.map(({ x }) => x)) + WIDTH + PAD;
  const height = Math.max(...nodes.map(({ y }) => y)) + HEIGHT + PAD;
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  for (const node of nodes) {
    if (node.parent === undefined) continue;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const x1 = node.parent.x + WIDTH, y1 = node.parent.y + HEIGHT / 2, x2 = node.x, y2 = node.y + HEIGHT / 2, mid = x1 + GAP_X / 2;
    path.setAttribute('d', y1 === y2 ? `M${x1},${y1}H${x2}` : `M${x1},${y1}H${mid - 8}Q${mid},${y1} ${mid},${y1 + 8}V${y2 - 8}Q${mid},${y2} ${mid + 8},${y2}H${x2}`);
    node.path = path;
    svg.append(path);
  }
  canvas.replaceChildren(svg, ...nodes.map((node) => {
    const id = node.type === 'step' ? node.step.id : node.id;
    const card = el('button', { type: 'button' });
    Object.assign(card.style, { left: `${node.x}px`, top: `${node.y}px` });
    if (node.type === 'more') {
      card.textContent = node.text;
      card.onclick = () => { expanded.add(node.group); const step = events[at - 1]?.node.step; buildNodes(); drawStage(); go(Math.max(0, events.findIndex((e) => e.node.step === step) + 1)); };
    } else {
      const parts = nameOf(id).split('.');
      const last = parts.pop();
      card.append(el('b', {}, last, parts.length ? el('small', { textContent: ` ${parts.join('.')}` }) : undefined), node.line = el('span'));
      card.title = nameOf(id);
      card.onclick = () => { stop(); if (node.type === 'step') go(node.leave); else inspectIdle(node.id); };
    }
    node.card = card;
    return card;
  }));
};

const stateOf = (node) => (at >= node.leave ? 'done' : at >= node.enter ? 'open' : 'waiting');
const paint = () => {
  const now = events[at - 1];
  for (const node of nodes) {
    const threw = node.type === 'step' && node.step.outcome === 'threw';
    if (node.type === 'step') {
      const state = stateOf(node);
      const kind = kindOf(node.step.id);
      node.card.className = ['card', state, threw && 'threw', kind !== 'code' && 'edge', now?.node === node && 'current', state === 'done' && differs(node.step) && 'differs'].filter(Boolean).join(' ');
      node.line.textContent = state === 'done' ? `${threw ? 'threw' : '→'} ${oneLine(node.step.value)}` : state === 'open' ? 'running' : kind === 'code' ? '' : `a ${kind}, not real code`;
      if (node.path) node.path.setAttribute('class', now?.node === node ? 'now' : state === 'waiting' ? '' : threw && state === 'done' ? 'on threw' : 'on');
    } else {
      node.card.className = `card ${node.type}`;
      if (node.type === 'ghost') node.line.textContent = 'did not run';
      node.path?.setAttribute('class', 'ghost');
    }
  }
};

const code = (text) => el('code', { textContent: text });
const narrate = () => {
  const now = events[at - 1];
  if (now === undefined) return $('narration').replaceChildren('Press Play, or use the arrow keys.');
  const { step } = now.node;
  const parent = now.node.parent?.step;
  const name = nameOf(step.id);
  if (now.type === 'enter')
    return $('narration').replaceChildren(...(parent ? [code(nameOf(parent.id)), ' calls ', code(name)] : [code(name), ' starts']), step.changed === 'args' ? ' with your changed inputs' : '');
  return $('narration').replaceChildren(code(name), step.changed === 'returns' || step.changed === 'throws' ? ' gives your value: ' : step.outcome === 'threw' ? ' throws ' : ' returns ', oneLine(step.value));
};

const codeOf = (id, step) => {
  const fn = functionOf.get(id);
  if (fn === undefined) return undefined;
  const ran = new Set(step ? flat(step.steps).map((inner) => lastPart(inner.id)) : []);
  const lines = Map.groupBy(callsOf.get(id) ?? [], ({ line }) => line);
  return el('pre', { className: 'source' }, ...fn.source.split('\n').map((text, index) => {
    const here = lines.get(fn.firstLine + index);
    const state = here === undefined || step === undefined ? '' : here.some(({ callee }) => ran.has(lastPart(callee))) ? 'ran' : 'idle';
    return el('span', { className: state, textContent: text || ' ' });
  }));
};
const placeOf = (id) => {
  const fn = functionOf.get(id);
  return fn && el('p', { className: 'place' }, `${fn.file}:${fn.firstLine}`, el('a', { href: `vscode://file${listing.root}/${fn.file}:${fn.firstLine}`, textContent: 'Open in VS Code' }));
};
const inspectIdle = (id) => $('inspector').replaceChildren(...[el('h2', { textContent: nameOf(id) }), placeOf(id), el('p', { className: 'hint', textContent: 'This call is in the code, but this scenario did not reach it.' }), codeOf(id)].filter(Boolean));

const whatIf = (step, isRoot) => {
  const fn = functionOf.get(step.id);
  const hasSelf = fn?.params[0]?.name === 'this';
  const isDirectRoot = isRoot && scenario.base.kind === 'direct';
  const inputs = isDirectRoot ? scenario.base.args : step.expressions?.slice(hasSelf ? 1 : 0);
  const names = isDirectRoot || !hasSelf ? fn?.params : fn?.params.slice(1);
  const canChangeInputs = isDirectRoot || (fn?.runnable && inputs?.length > 0);
  const choice = el('select', { ariaLabel: 'What to change' }, ...[
    canChangeInputs && ['args', `${lastPart(step.id)} gets other inputs`],
    ['returns', `${lastPart(step.id)} returns another value`],
    ['throws', `${lastPart(step.id)} throws an error`],
  ].filter(Boolean).map(([value, textContent]) => el('option', { value, textContent })));
  if (kindOf(step.id) !== 'code' || !isRoot) choice.value = 'returns';
  const fields = el('div');
  let areas = [];
  const draw = () => {
    const known = changes.find((one) => one.id === step.id && one.nth === step.nth && one.kind === choice.value)?.texts;
    const texts = known ?? (choice.value === 'args' ? inputs : [choice.value === 'throws' ? "new Error('It broke')" : step.valueExpression ?? 'undefined']);
    areas = texts.map((value, index) => el('textarea', { rows: 1, spellcheck: false, value, ariaLabel: choice.value === 'args' ? names?.[index]?.name ?? `input ${index + 1}` : 'value' }));
    fields.replaceChildren(...areas.flatMap((area, index) => [choice.value === 'args' ? el('div', { className: 'name', textContent: names?.[index]?.name ?? `input ${index + 1}` }) : '', area]));
  };
  choice.onchange = draw;
  draw();
  const button = el('button', { type: 'button', className: 'main', textContent: 'Play with this change' });
  button.onclick = async () => {
    button.disabled = true;
    button.textContent = scenario.base.kind === 'test' ? 'Running the test' : 'Running';
    const texts = areas.map(({ value }) => value);
    if (isDirectRoot && choice.value === 'args') await load({ ...scenario, base: { ...scenario.base, args: texts } }, changes, { compare: true, focus: step });
    else await load(scenario, [...changes.filter((one) => one.id !== step.id || one.nth !== step.nth), { id: step.id, nth: step.nth, kind: choice.value, texts, isAsync: step.isAsync }], { compare: true, focus: step });
  };
  return el('section', { className: 'what-if' }, el('h3', { textContent: 'What if…' }), choice, fields, button);
};

const inspect = () => {
  const now = events[at - 1];
  if (now === undefined) return $('inspector').replaceChildren(el('p', { className: 'hint', textContent: 'Click a call to see what went in, what came out, and its code.' }));
  const { step } = now.node;
  const fn = functionOf.get(step.id);
  const kind = kindOf(step.id);
  const isDone = at >= now.node.leave;
  const parts = [el('h2', { textContent: nameOf(step.id) }), placeOf(step.id)];
  if (kind !== 'code') parts.push(el('p', { className: 'hint', textContent: `This is a ${kind}. It gives a prepared value in place of real code.` }));
  parts.push(el('h3', { textContent: 'What went in' }));
  if (step.args.length === 0) parts.push(el('p', { className: 'hint', textContent: 'Nothing.' }));
  step.args.forEach((arg, index) => parts.push(el('div', { className: 'name', textContent: fn?.params[index]?.name ?? `argument ${index + 1}` }), el('pre', { textContent: plain(arg) })));
  parts.push(el('h3', { textContent: 'What came out' }), isDone ? el('pre', { className: step.outcome === 'threw' ? 'threw' : '', textContent: plain(step.value) }) : el('p', { className: 'hint', textContent: 'It still runs at this step.' }));
  const before = baseline?.get(keyOf(step));
  if (isDone && before && differs(step)) parts.push(el('div', { className: 'name', textContent: 'before your change' }), el('pre', { textContent: plain(before.value) }));
  parts.push(whatIf(step, now.node.parent === undefined));
  const source = codeOf(step.id, step);
  if (source) parts.push(el('h3', { textContent: 'Code' }), el('p', { className: 'hint', textContent: 'Green lines made a call in this run. Faded lines have a call that did not run.' }), source);
  $('inspector').replaceChildren(...parts.filter(Boolean));
};

const go = (next) => {
  at = Math.max(0, Math.min(events.length, next));
  $('seek').value = at;
  $('count').textContent = `${at} of ${events.length}`;
  paint();
  narrate();
  inspect();
  const node = events[at - 1]?.node;
  const stage = $('stage');
  if (node) stage.scrollTo({ left: node.x - stage.clientWidth / 2 + WIDTH / 2, top: node.y - stage.clientHeight / 2 + HEIGHT / 2 });
};
const stop = () => { clearInterval(timer); timer = undefined; $('play').textContent = 'Play'; };
const start = () => {
  if (events.length === 0) return;
  if (at >= events.length) go(0);
  $('play').textContent = 'Pause';
  clearInterval(timer);
  timer = setInterval(() => { if (at >= events.length) stop(); else go(at + 1); }, Number($('speed').value));
  go(at + 1);
};

const summarize = () => {
  const total = flat(trace.roots).length;
  const parts = [`${total} call${total === 1 ? '' : 's'}`];
  if (trace.dropped) parts.push(`${trace.dropped} more not recorded`);
  const results = { returned: ['good', 'returns a value'], threw: ['bad', `throws ${oneLine(trace.value.split('\n')[0])}`], 'test-passed': ['good', changes.length ? 'the test still passes' : 'the test passes'], 'test-failed': ['bad', changes.length ? 'the test fails with your change' : 'the test fails'] };
  const [className, text] = results[trace.outcome] ?? ['bad', oneLine(trace.value.split('\n')[0] || trace.outcome)];
  const line = [parts.join(', '), ', ', el('span', { className, textContent: text })];
  if (baseline) {
    const steps = flat(trace.roots);
    const keys = new Set(steps.map(keyOf));
    const changed = steps.filter(differs).length;
    const gone = [...baseline.keys()].filter((key) => !keys.has(key)).length;
    line.push(el('span', { className: 'note', textContent: `. Your change gives ${changed} different or new call${changed === 1 ? '' : 's'}, and ${gone} no longer run${gone === 1 ? 's' : ''}` }));
  }
  $('summary').replaceChildren(...line, '.');
};
const drawActions = () => {
  const actions = [];
  if (baseline) actions.push(el('button', { type: 'button', textContent: 'Undo the change', onclick: () => load(original, original.changes) }));
  const name = el('input', { placeholder: 'Name this run', ariaLabel: 'Name of the saved run' });
  const save = el('button', { type: 'button', textContent: 'Save', onclick: async () => {
    if (name.value.trim() === '') return name.focus();
    listing = await post('/api/save', { name: name.value.trim(), base: scenario.base, changes });
    name.value = '';
    drawLibrary();
  } });
  actions.push(name, save);
  if (scenario.kind === 'saved') actions.push(el('button', { type: 'button', textContent: 'Delete', onclick: async () => { listing = await post('/api/forget', { id: scenario.id }); drawLibrary(); } }));
  $('actions').replaceChildren(...actions);
};

let original, loading = 0;
const load = async (next, nextChanges, { compare = false, focus } = {}) => {
  stop();
  const mine = ++loading;
  const before = compare ? baseline ?? new Map(flat(trace.roots).map((step) => [keyOf(step), step])) : undefined;
  if (!compare) {
    original = next;
    $('title').textContent = next.name;
    $('summary').textContent = 'Running';
    $('actions').replaceChildren();
    expanded = new Set();
  }
  const answer = await post('/api/play', { base: next.base, changes: nextChanges });
  if (mine !== loading) return;
  scenario = next;
  changes = nextChanges;
  trace = answer;
  baseline = before;
  settled = settledBeforeChange(trace.roots);
  buildNodes();
  $('transport').hidden = events.length === 0;
  $('seek').max = events.length;
  drawStage();
  summarize();
  drawActions();
  drawLibrary();
  const target = focus && events.findIndex(({ node }) => keyOf(node.step) === keyOf(focus));
  go(target > 0 ? target : 0);
  if (events.length > 0 && focus) start();
};

const drawLibrary = () => {
  $('repo').textContent = listing.repo;
  const tests = listing.scenarios.filter(({ kind }) => kind === 'test').length;
  $('recording').textContent = { running: `Recording your tests: ${tests} so far.`, done: `${tests} tests recorded.`, none: 'This repo has no Jest tests that the playground can run.' }[listing.testState];
  const query = $('find').value.toLowerCase();
  const wanted = listing.scenarios.filter(({ name, group }) => `${group} ${name}`.toLowerCase().includes(query));
  const isOpen = new Set([...document.querySelectorAll('#groups details[open]')].map(({ dataset }) => dataset.group));
  const isFirst = $('groups').childElementCount === 0;
  $('groups').replaceChildren(...[...Map.groupBy(wanted, ({ group }) => group)].map(([group, all]) => {
    const isTest = all[0].kind === 'test';
    const box = el('details', { open: (query !== '' && wanted.length < 80) || isOpen.has(group) || group === 'Saved' || (isFirst && !isTest) },
      el('summary', {}, isTest ? group.split('/').at(-1).replace(/\.(spec|test)\.[jt]sx?$/, '') : group, ' ', el('small', { textContent: `${all.length}${isTest ? ' tests' : ''}` })),
      ...all.map((one) => {
        const button = el('button', { type: 'button', className: one.passed === false ? 'failed' : '', textContent: one.name, onclick: () => load(one, one.changes) });
        if (one.id === original?.id) button.setAttribute('aria-current', 'true');
        return button;
      }));
    box.dataset.group = group;
    return box;
  }));
};

$('find').oninput = drawLibrary;
$('play').onclick = () => (timer ? stop() : start());
$('next').onclick = () => { stop(); go(at + 1); };
$('back').onclick = () => { stop(); go(at - 1); };
$('first').onclick = () => { stop(); go(0); };
$('seek').oninput = () => { stop(); go(Number($('seek').value)); };
$('speed').onchange = () => { if (timer) start(); };
$('ghosts').onchange = () => { if (!trace) return; const step = events[at - 1]?.node.step; const type = events[at - 1]?.type; buildNodes(); drawStage(); go(events.findIndex((e) => e.node.step === step && e.type === type) + 1); };
document.addEventListener('keydown', (event) => {
  if (event.target.closest('input, textarea, select')) return;
  if (event.key === 'ArrowRight') { event.preventDefault(); $('next').click(); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); $('back').click(); }
  if (event.key === ' ' && !event.target.closest('button, summary, a')) { event.preventDefault(); $('play').click(); }
});

listing = await get('/api/scenarios');
drawLibrary();
const handed = sessionStorage.getItem('callmap.scenario');
if (handed) {
  sessionStorage.removeItem('callmap.scenario');
  const { name, base } = JSON.parse(handed);
  void load({ id: 'handed', name, kind: 'direct', base, changes: [] }, []);
}
while (listing.testState === 'running') {
  await new Promise((done) => setTimeout(done, 1200));
  listing = await get('/api/scenarios');
  drawLibrary();
}
