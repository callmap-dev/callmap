const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== undefined && child !== null));
  return node;
};
const functions = await_functions();
async function await_functions() {
  const list = await (await fetch('/api/functions')).json();
  return { list, byId: new Map(list.map((entry) => [entry.id, entry])) };
}
const shortName = (id) => id.split('#')[1] ?? id;
const oneLine = (text) => text.replace(/\s+/g, ' ').slice(0, 160);
const time = (ms) => (ms < 1 ? '<1 ms' : `${Math.round(ms)} ms`);

const FAILURES = {
  threw: 'Threw', 'timed-out': 'Timed out', 'failed-to-load': 'The module did not load',
  'bad-input': 'An input failed', exited: 'The process exited',
};

const stepView = (step, byId, replay) => {
  const target = byId.get(step.id);
  const detail = el('div', { className: 'detail' });
  step.args.forEach((arg, at) => detail.append(el('div', { textContent: target?.params[at]?.name ?? `argument ${at + 1}` }), el('pre', { textContent: arg })));
  detail.append(el('div', { textContent: step.outcome === 'threw' ? 'threw' : 'returned' }), el('pre', { textContent: step.value }));
  if (target?.runnable && step.expressions !== null) {
    const button = el('button', { type: 'button', textContent: `Run ${shortName(step.id)} with these inputs` });
    button.onclick = () => replay(target, step.expressions);
    detail.append(el('div', { className: 'bar' }, button));
  } else detail.append(el('p', { className: 'needs', textContent: step.id.startsWith('stub#') ? 'A stub gave this value. Change it in the inputs above.' : target?.runnable ? `Cannot run alone with these inputs: ${step.unwritable}.` : 'A nested function runs only inside its caller.' }));
  if (step.steps.length > 0) detail.append(stepsView(step.steps, byId, replay));
  return el('li', {}, el('details', { className: step.outcome },
    el('summary', {}, el('span', { className: 'name', textContent: shortName(step.id) }), el('span', { className: 'value', textContent: `${step.outcome === 'threw' ? 'threw' : '→'} ${oneLine(step.value)}` }), el('span', { className: 'ms', textContent: time(step.ms) })),
    detail));
};
const stepsView = (steps, byId, replay) => el('ul', { className: 'steps' }, ...steps.map((step) => stepView(step, byId, replay)));

const fitted = (fn, values) => {
  const rest = fn.params.length - 1;
  return values && fn.params[rest]?.name.startsWith('...') ? [...values.slice(0, rest), `[${values.slice(rest).join(', ')}]`] : values;
};

const runPanel = (fn, byId, { onRun = () => {}, inputs: given, replay }) => {
  const inputs = fitted(fn, given);
  const recorded = fn.recorded.map((values) => fitted(fn, values));
  const panel = el('section', { className: 'play' });
  panel.setAttribute('aria-label', `Run ${fn.name}`);
  panel.append(el('h3', {}, `Run ${fn.name}`, fn.returns ? el('code', { textContent: fn.returns }) : undefined));
  if (!fn.runnable) {
    panel.append(el('p', { textContent: 'This function runs only inside its caller. Run the caller, and this function shows in the trace.' }));
    return panel;
  }
  const areas = fn.params.map((param, at) => {
    const area = el('textarea', { rows: 1, spellcheck: false, value: inputs?.[at] ?? recorded[0]?.[at] ?? param.sample });
    area.onkeydown = (event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void run(); } };
    const label = el('label', {}, el('div', { className: 'param' }, param.name, el('span', { textContent: param.type })), area);
    if (!param.fillable && inputs === undefined && fn.recorded.length === 0) {
      label.className = 'unfilled';
      label.append(el('p', { className: 'needs', textContent: 'No sample fits this type. Write an expression.' }));
    }
    panel.append(label);
    return area;
  });
  if (areas.length === 0) panel.append(el('p', { textContent: 'This function takes no input.' }));
  if (fn.recorded.length > 0 && areas.length > 0) {
    const fill = (values) => areas.forEach((area, at) => { area.value = values[at] ?? 'undefined'; });
    panel.append(el('div', { className: 'bar' }, 'Recorded inputs',
      ...recorded.slice(0, 4).map((values, at) => el('button', { type: 'button', textContent: String(at + 1), title: oneLine(values.join(', ')), onclick: () => fill(values) })),
      el('button', { type: 'button', textContent: 'Sample', onclick: () => fill(fn.params.map(({ sample }) => sample)) })));
  }
  const button = el('button', { type: 'button', className: 'run', textContent: 'Run' });
  const effects = el('input', { type: 'checkbox' });
  const result = el('div');
  result.setAttribute('aria-live', 'polite');
  const run = async () => {
    button.disabled = true;
    button.textContent = 'Running';
    try {
      const response = await fetch('/api/run', { method: 'POST', body: JSON.stringify({ id: fn.id, args: areas.map(({ value }) => value), allowEffects: effects.checked }) });
      if (!response.ok) throw new Error(await response.text());
      const answer = await response.json();
      const good = answer.outcome === 'returned';
      result.replaceChildren(
        el('p', { className: `outcome ${good ? 'returned' : 'bad'}` }, good ? 'Returned ' : `${FAILURES[answer.outcome]} `, answer.root ? el('span', { textContent: time(answer.root.ms) }) : undefined),
        el('pre', { textContent: answer.value }));
      if (answer.logs) result.append(el('p', { className: 'eyebrow', textContent: 'Output' }), el('pre', { textContent: answer.logs }));
      if (answer.root?.steps.length > 0) result.append(el('div', { className: 'trace' }, el('p', { className: 'eyebrow', textContent: `Calls inside this run${answer.dropped ? `, ${answer.dropped} more not shown` : ''}` }), stepsView(answer.root.steps, byId, replay)));
      if (answer.root) {
        const step = el('button', { type: 'button', textContent: 'Play it step by step' });
        step.onclick = () => {
          sessionStorage.setItem('callmap.scenario', JSON.stringify({ name: fn.name, base: { kind: 'direct', start: fn.id, args: areas.map(({ value }) => value) } }));
          location.href = '/scenarios';
        };
        result.append(el('div', { className: 'bar' }, step));
      }
      onRun(answer.root);
    } catch (error) {
      result.replaceChildren(el('p', { className: 'outcome bad', textContent: 'The server did not answer' }), el('pre', { textContent: String(error) }));
    } finally {
      button.disabled = false;
      button.textContent = 'Run';
    }
  };
  button.onclick = run;
  panel.append(el('div', { className: 'bar' }, button, el('label', { className: 'effects', title: 'Off: the run sees a read-only disk and no network.' }, effects, 'Allow writes and network')), result);
  return panel;
};

const switcher = (current) => {
  const link = (href, text) => {
    const node = el('a', { href, textContent: text });
    if (href === current) node.setAttribute('aria-current', 'page');
    return node;
  };
  return el('div', { className: 'play-switch' }, link('/scenarios', 'Scenarios'), link('/', 'Map'), link('/notebook', 'Notebook'));
};

const paintRun = (root) => {
  const counts = new Map();
  const pairs = new Set();
  const visit = (step) => {
    counts.set(step.id, (counts.get(step.id) ?? 0) + 1);
    for (const inner of step.steps) { pairs.add(`${step.id}\n${inner.id}`); visit(inner); }
  };
  if (root) visit(root);
  document.querySelectorAll('.ran-badge').forEach((badge) => badge.remove());
  for (const box of document.querySelectorAll('[data-box]')) {
    const count = counts.get(box.dataset.box);
    box.classList.toggle('ran', count !== undefined);
    const rect = box.querySelector('rect');
    if (count === undefined || rect === null) continue;
    const badge = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    badge.setAttribute('class', 'ran-badge');
    badge.setAttribute('x', String(Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'))));
    badge.setAttribute('y', String(Number(rect.getAttribute('y')) - 7));
    badge.textContent = `ran ${count}×`;
    box.append(badge);
  }
  for (const line of document.querySelectorAll('[data-line]')) line.classList.toggle('ran', pairs.has(`${line.dataset.from}\n${line.dataset.to}`));
};

const startMap = async () => {
  document.querySelector('.top-bar').append(switcher('/'));
  const { list, byId } = await functions;
  let lastRoot;
  const mount = (section) => {
    const place = section.querySelector('.code-place');
    const name = section.querySelector('h2')?.textContent;
    if (place === null || section.querySelector('.play') !== null) return;
    const at = place.firstChild.textContent.trim();
    const fn = list.find((entry) => `${entry.file}:${entry.firstLine}` === at && entry.name === name);
    if (fn === undefined) return;
    const show = (target, inputs) => {
      const panel = runPanel(target, byId, { inputs, replay: show, onRun: (root) => { lastRoot = root; paintRun(root); } });
      section.querySelector('.play')?.remove();
      place.after(panel);
      if (inputs !== undefined) panel.querySelector('.run')?.click();
    };
    show(fn);
  };
  new MutationObserver(() => { const section = document.querySelector('.code-panel'); if (section) mount(section); }).observe(document.querySelector('.code-panel'), { childList: true });
  new MutationObserver((changes) => { if (lastRoot && changes.some(({ addedNodes }) => [...addedNodes].some((node) => node.classList?.contains('boxes')))) paintRun(lastRoot); }).observe(document.querySelector('#graph'), { childList: true, subtree: true });
};

const startNotebook = async () => {
  const { list, byId } = await functions;
  const main = el('main');
  const files = [...new Set(list.map(({ file }) => file))];
  const filter = el('input', { type: 'search', placeholder: 'Find a file or a function' });
  filter.setAttribute('aria-label', 'Find a file or a function');
  const buttons = el('div');
  let current;
  const open = (file, focusId, inputs) => {
    current = file;
    main.replaceChildren(...list.filter((entry) => entry.file === file).map((fn) => {
      const panel = runPanel(fn, byId, { inputs: fn.id === focusId ? inputs : undefined, replay: (target, values) => open(target.file, target.id, values) });
      const article = el('article', {}, el('pre', { textContent: fn.source }), panel);
      if (fn.id === focusId) requestAnimationFrame(() => { article.scrollIntoView(); panel.querySelector('.run')?.click(); });
      return article;
    }));
    draw();
  };
  const draw = () => {
    const query = filter.value.toLowerCase();
    buttons.replaceChildren(...files.filter((file) => file.toLowerCase().includes(query) || list.some((fn) => fn.file === file && fn.name.toLowerCase().includes(query))).map((file) => {
      const button = el('button', { type: 'button', textContent: file, onclick: () => open(file) });
      if (file === current) button.setAttribute('aria-current', 'true');
      return button;
    }));
  };
  filter.oninput = draw;
  document.body.append(el('header', {}, el('strong', { textContent: 'Callmap' }), switcher('/notebook')), el('nav', { className: 'files' }, filter, buttons), main);
  open(files[0]);
};

void (document.body.classList.contains('notebook') ? startNotebook() : startMap());
