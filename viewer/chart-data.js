// Keep the disclosure and scroll region stable when the plot is redrawn.
// Build rows only on demand. Simulation histories can append to the same series.
window.chartData = (() => {
  const panels = new WeakMap();

  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

  // Compare displayed numbers, including histogram and interval lower bounds.
  // Preserve whole labels such as movie titles beginning with a number.
  function key(value) {
    if (typeof value === 'number') return value;
    const text = String(value ?? '').trim().replaceAll('−', '-');
    if (/^(?:|—|N\/A|Not reported|Interpolated)$/i.test(text)) return null;
    if (/^[A-Z][a-z]{2} \d{4}$/.test(text)) {
      const month = Date.parse('1 ' + text + ' UTC');
      if (Number.isFinite(month)) return month;
    }
    const match = text.match(/^([<>]?)([+-]?[\d,]*\.?\d+)(?:%|×| SD)?(?: to .+| \(.+\))?$/);
    if (!match) return text;
    const number = Number(match[2].replaceAll(',', ''));
    // Place a censored value just below or above its displayed threshold.
    return number + (match[1] === '<' ? -1 : match[1] === '>' ? 1 : 0) * Math.abs(number) * Number.EPSILON;
  }

  function compare(panel, a, b) {
    const x = a.keys[panel.column], y = b.keys[panel.column];
    if (x === y) return a.index - b.index;
    if (x === null || y === null) return x === null ? 1 : -1;
    const delta = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(x, y);
    return delta * panel.direction || a.index - b.index;
  }

  function makeHeader(panel, headers) {
    const { grid, region } = panel;
    panel.headers = headers.slice();
    panel.column = null;
    grid.replaceChildren();
    grid.createCaption();
    const head = grid.createTHead().insertRow();
    const body = grid.createTBody();
    headers.forEach((label, column) => {
      const th = document.createElement('th');
      th.scope = 'col';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.title = 'Sort by ' + label;
      button.addEventListener('click', () => {
        panel.direction = panel.column === column ? -panel.direction : 1;
        panel.column = column;
        head.querySelector('[aria-sort]')?.removeAttribute('aria-sort');
        th.setAttribute('aria-sort', panel.direction === 1 ? 'ascending' : 'descending');
        panel.entries.sort((a, b) => compare(panel, a, b));
        if (panel.entries.length) body.replaceChildren(...panel.entries.map(entry => entry.row));
        region.scrollTop = 0;
      });
      th.append(button);
      head.append(th);
    });
  }

  function render(panel, caption, headers, rows, history) {
    const { grid, entries } = panel;
    const changed = !panel.headers || headers.length !== panel.headers.length ||
      headers.some((label, i) => label !== panel.headers[i]);
    if (changed) makeHeader(panel, headers);
    grid.caption.textContent = caption;
    const body = grid.tBodies[0];
    const append = history && history === panel.history && !changed;
    if (!append) {
      body.replaceChildren();
      entries.length = 0;
      panel.history = history;
    }
    const values = rows(entries.length);
    if (!entries.length) {
      body.replaceChildren();
      if (!values.length) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = headers.length;
        cell.textContent = 'No data for this selection.';
        return;
      }
      panel.numeric = headers.map((_, i) => {
        const sample = values.find(row => key(row[i]) !== null);
        return sample && typeof key(sample[i]) === 'number';
      });
      grid.tHead.querySelectorAll('th').forEach((th, i) => th.classList.toggle('numeric', Boolean(panel.numeric[i])));
    }
    for (const cells of values) {
      const row = document.createElement('tr');
      const entry = { row, keys: cells.map(key), index: entries.length };
      cells.forEach((value, i) => {
        const cell = row.insertCell();
        cell.textContent = value ?? '—';
        if (panel.numeric[i]) cell.className = 'numeric';
      });
      // A sorted, running simulation only needs to insert the new rounds.
      let pos = entries.length;
      if (append && panel.column !== null) {
        while (pos && compare(panel, entry, entries[pos - 1]) < 0) pos--;
      }
      if (append) body.insertBefore(row, entries[pos]?.row ?? null);
      entries.splice(pos, 0, entry);
    }
    if (!append) {
      if (panel.column !== null) entries.sort((a, b) => compare(panel, a, b));
      body.append(...entries.map(entry => entry.row));
    }
  }

  function updateLabel({ details, summary, region }) {
    summary.title = details.open ? 'Hide data table' : 'Show data table';
    summary.setAttribute('aria-label', summary.title + ' for ' + region.getAttribute('aria-label'));
  }

  function revealTable({ details, summary, region }) {
    // The icon's positioning container starts at the chart heading. Content
    // after the table (legends, controls, etc.) doesn't need to fit with it.
    const chart = summary.offsetParent || summary;
    const heading = chart.previousElementSibling?.matches('summary') ? chart.previousElementSibling : chart;
    const top = Math.min(heading.getBoundingClientRect().top, summary.getBoundingClientRect().top);
    region.style.maxHeight = '';
    const space = Math.floor(window.innerHeight - (region.getBoundingClientRect().top - top) - 24);
    const fits = space >= Math.min(128, region.offsetHeight);
    if (fits && space < region.offsetHeight) region.style.maxHeight = space + 'px';
    // Include the heading in the scroll target when there is room for a few rows.
    details.style.scrollMarginTop = (fits ? details.getBoundingClientRect().top - top + 12 : 12) + 'px';
    summary.style.scrollMarginTop = (summary.getBoundingClientRect().top - top + 12) + 'px';
    details.scrollIntoView({ block: 'nearest' });
  }

  function table(anchor, caption, headers, rows, history = null) {
    let panel = panels.get(anchor);
    if (!panel) {
      const details = document.createElement('details');
      details.className = 'chart-data';
      const summary = document.createElement('summary');
      summary.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18M3 14.5h18M9 9v11M15 9v11"/></svg>';
      const region = document.createElement('div');
      region.tabIndex = 0;
      region.setAttribute('role', 'region');
      const grid = document.createElement('table');
      grid.className = 'chart-data-grid';
      region.append(grid);
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'chart-data-close';
      close.textContent = 'Close table ×';
      close.onclick = () => {
        details.open = false;
        summary.focus({ preventScroll: true });
        summary.scrollIntoView({ block: 'nearest' });
      };
      details.append(summary, close, region);
      anchor.after(details);
      panel = { details, summary, region, grid, entries: [] };
      panels.set(anchor, panel);
      details.addEventListener('toggle', () => {
        updateLabel(panel);
        if (details.open) {
          panel.render();
          revealTable(panel);
        }
      });
    }
    const { details, region } = panel;
    region.setAttribute('aria-label', caption);
    updateLabel(panel);
    panel.render = () => render(panel, caption, headers, rows, history);
    if (details.open) panel.render();
  }

  function histogram(anchor, caption, counts, edges, unit) {
    const range = i => edges[i] + ' to ' + edges[i + 1] + unit;
    table(anchor, caption, ['Range', 'Participants'], () => counts.map((n, i) => [range(i), n]));
    const peak = Math.max(...counts);
    const total = counts.reduce((a, b) => a + b, 0);
    const quartile = fraction => {
      let sum = 0;
      return counts.findIndex(n => (sum += n) >= total * fraction);
    };
    return 'Most populated range: ' + counts.flatMap((n, i) => n === peak ? [range(i)] : []).join(' and ') +
      ' (' + peak + ' participants). The middle half falls within ' +
      edges[quartile(.25)] + ' to ' + edges[quartile(.75) + 1] + unit + '.';
  }

  function clear(anchor) {
    panels.get(anchor)?.details.remove();
    panels.delete(anchor);
  }

  // Ignore height changes caused by drawing the plot or opening a table.
  function watchWidth(container, redraw) {
    if (!window.ResizeObserver) return;
    let width = container.clientWidth;
    new ResizeObserver(() => {
      if (!container.clientWidth || width === container.clientWidth) return;
      width = container.clientWidth;
      const focused = container.querySelector('svg:focus');
      redraw();
      if (focused) container.querySelector('svg')?.focus({ preventScroll: true });
    }).observe(container);
  }

  function plotPoint(svg, event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  }

  // Wide hit strokes make thin lines tappable, but SVG stacking order is
  // arbitrary where two strokes overlap. Compare distances to drawn segments.
  function bindCurves(svg, curves, select) {
    function nearest(event) {
      const { x, y } = plotPoint(svg, event);
      let best = Infinity, closest;
      for (const [id, { points }] of curves) {
        for (let i = 1; i < points.length; i++) {
          const [x0, y0] = points[i - 1];
          const dx = points[i][0] - x0, dy = points[i][1] - y0;
          const t = Math.min(1, Math.max(0,
            ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
          const distance = (x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2;
          if (distance < best) { best = distance; closest = id; }
        }
      }
      return closest;
    }

    let hovered;
    function highlight(hit) {
      if (hovered === hit) return;
      hovered?.classList.remove('is-nearest');
      hit?.classList.add('is-nearest');
      hovered = hit;
    }
    for (const [id, { hit }] of curves) {
      hit.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch') highlight(curves.get(nearest(event)).hit);
      });
      hit.addEventListener('pointerleave', () => highlight(null));
      hit.addEventListener('click', event => {
        // Assistive technology can activate a specific button without coordinates.
        const chosen = event.detail ? nearest(event) : id;
        if (document.activeElement === hit && chosen !== id) {
          curves.get(chosen).hit.focus({ preventScroll: true });
        }
        select(chosen);
      });
      hit.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select(id);
        }
      });
    }
  }

  return { table, histogram, clear, watchWidth, plotPoint, bindCurves };
})();
