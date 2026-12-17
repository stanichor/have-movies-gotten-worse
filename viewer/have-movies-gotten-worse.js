// Curves and intervals come from the ML-1M and ML-25M analysis exports.
// Keep the static figure in place until the interactive version is ready.
(() => {
  "use strict";
  const ink = "#142e46", muted = "#506981", grid = "#e0e9f1";
  const blue = "#225fc5", teal = "#008878", orange = "#e34b19";
  const paper = { stroke: "white", "stroke-width": 4, "paint-order": "stroke" };
  const ring = { stroke: "white", "stroke-width": 1.7 };
  const fixed = (v, digits = 2) => v == null ? "—" : v.toFixed(digits);
  const signed = (v, digits = 2) => v == null ? "—" :
    (Number(v.toFixed(digits)) === 0 ? "" : v > 0 ? "+" : "−") + fixed(Math.abs(v), digits);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

  function html(parent, tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }

  function svgNode(parent, tag, attrs, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (text != null) el.textContent = text;
    parent.append(el);
    return el;
  }

  function axes(width, years, [min, max], ticks, unit, { bars = false, endLabels = false, compactTicks } = {}) {
    const small = width < 470;
    const height = clamp(Math.round(width * .545), 275, 590);
    const size = small ? 11.5 : width > 660 ? 14.5 : 13;
    const left = small ? 35 : 48;
    const right = width - (endLabels ? (small ? 76 : 84) : (small ? 15 : 22));
    const top = small ? 31 : 37, bottom = height - (small ? 51 : 60);
    const step = (right - left) / (years.length - (bars ? 0 : 1));
    const x = i => left + (i + (bars ? .5 : 0)) * step;
    const y = value => bottom - (value - min) / (max - min) * (bottom - top);
    const svg = svgNode(document.createDocumentFragment(), "svg", {
      viewBox: `0 0 ${width} ${height}`, tabindex: 0, role: "img", "font-family": "system-ui, sans-serif"
    });
    const line = (x1, y1, x2, y2, stroke = grid, weight = 1) =>
      svgNode(svg, "line", { x1, y1, x2, y2, stroke, "stroke-width": weight });
    const dot = (cx, cy, r, fill, attrs = ring) => svgNode(svg, "circle", { cx, cy, r, fill, ...attrs });
    const label = (x, y, text, fill = muted, anchor = "middle", weight = 450, fontSize = size, attrs = {}) =>
      svgNode(svg, "text", { x, y, fill, "text-anchor": anchor, "dominant-baseline": "central",
        "font-size": fontSize, "font-weight": weight, ...attrs }, text);
    function curve(values, stroke, weight, at = x) {
      const d = values.map((v, i) => v == null ? "" :
        (values[i - 1] == null ? "M" : "L") + at(i).toFixed(2) + " " + y(v).toFixed(2)).join("");
      return svgNode(svg, "path", { d, fill: "none", stroke, "stroke-width": weight,
        "stroke-linejoin": "round", "stroke-linecap": "round" });
    }
    function band(a, b, fill, at = x, opacity = .15) {
      // A gap in coverage breaks both the line and its shading.
      let upper = [], lower = [];
      for (let i = 0; i <= a.length; i++) {
        if (a[i] != null && b[i] != null) {
          upper.push(at(i) + "," + y(a[i]));
          lower.push(at(i) + "," + y(b[i]));
        } else if (upper.length) {
          svgNode(svg, "polygon", { points: upper.concat(lower.reverse()).join(" "), fill, opacity });
          upper = [];
          lower = [];
        }
      }
    }
    const axisSize = size + (small ? 1 : 2);
    label(0, 11, unit + " ↑", ink, "start", 700, axisSize);
    for (const t of ticks) {
      line(left, y(t), right, y(t), t === 0 ? "#a5b9c8" : grid);
      label(left - 8, y(t), bars ? t : min < 0 ? signed(t, 1) : fixed(t, 1), muted, "end", 450, size - 1);
    }
    const yearTicks = small ? compactTicks || (step < 3.5 ? [0, 20, 40, 70] : [0, 20, 40, 60, 70])
      : [0, 10, 20, 30, 40, 50, 60, 70];
    for (const i of yearTicks) {
      line(x(i), top, x(i), bottom, grid, .85);
      label(x(i), bottom + 18, years[i], muted, "middle", 450, size - 1).dataset.yearTick = i;
    }
    label((left + right) / 2, height - 10, "Release year →", ink, "middle", 700, axisSize,
      { class: "release-year-axis" });
    return { svg, x, y, step, line, label, dot, curve, band, size, small, top, bottom };
  }

  function yearBadge(chart, years, width) {
    const { svg, x, bottom, label, size } = chart;
    const ticks = svg.querySelectorAll("[data-year-tick]");
    const badge = svgNode(svg, "g", { visibility: "hidden", "pointer-events": "none" });
    svgNode(badge, "rect", { x: -23, y: bottom + 6, width: 46, height: 24, rx: 3, fill: ink });
    const text = label(0, bottom + 18, "", "white", "middle", 650, size - 1);
    badge.append(text);
    return i => {
      if (i == null) {
        badge.setAttribute("visibility", "hidden");
        ticks.forEach(tick => tick.removeAttribute("visibility"));
        return;
      }
      const yearX = clamp(x(i), 23, width - 23);
      for (const tick of ticks) {
        const overlaps = Math.abs(x(Number(tick.dataset.yearTick)) - yearX) < 26 + size * 1.2;
        tick.setAttribute("visibility", overlaps ? "hidden" : "visible");
      }
      text.textContent = years[i];
      badge.setAttribute("transform", `translate(${yearX} 0)`);
      badge.setAttribute("visibility", "visible");
    };
  }

  function overall({ annual, fit, histogram: { years } }) {
    // The exported LOESS curve has a finer, evenly spaced grid than the yearly dots.
    function fitted(values, year) {
      const position = (year - years[0]) / (years.at(-1) - years[0]) * (values.length - 1);
      const j = Math.floor(position);
      return values[j] + (position - j) * (values[Math.ceil(position)] - values[j]);
    }
    return {
      title: "Older movies receive higher ratings in ML-1M",
      note: "Each dot represents a release year. Each movie gets equal weight in the fitted curve.",
      source: "MovieLens 1M · 3,680 rated movies",
      keys: [["Annual mean", "#8ea8bc", "dot"], ["LOESS fit and 90% confidence band", blue, "fit"]],
      headers: ["Release year", "Movies", "Annual mean", "LOESS", "Lower 90% CI", "Upper 90% CI"],
      row: i => [annual.counts[i], fixed(annual.mean[i], 3),
        ...[fit.mean, fit.lower, fit.upper].map(values => fixed(fitted(values, years[i]), 3))],
      tooltip(tip, i) {
        tip.replaceChildren();
        tip.setAttribute("aria-label", String(years[i]));
        html(tip, "span", "", "Annual mean");
        html(tip, "b", "", fixed(annual.mean[i]));
        html(tip, "span", "", "LOESS");
        html(tip, "b", "", fixed(fitted(fit.mean, years[i])));
      },
      draw(width) {
        const chart = axes(width, years, [2.5, 4.15], [2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4], "Average rating");
        const { x, y, small, dot, band, curve } = chart;
        const at = i => x(fit.grid[i] - years[0]);
        annual.mean.forEach((v, i) => dot(x(i), y(v), small ? 3.1 : 4.4, "#7093ad",
          { opacity: .68, stroke: "white", "stroke-width": .65 }));
        band(fit.lower, fit.upper, blue, at);
        curve(fit.mean, blue, small ? 2.4 : 3, at);
        chart.showYear = yearBadge(chart, years, width);
        // The ring stays visible even when the annual mean lies on the fit.
        chart.highlight = (guide, i) => {
          svgNode(guide, "circle", { cy: y(annual.mean[i]), r: small ? 5.5 : 7,
            fill: "none", stroke: ink, "stroke-width": 1.6 });
          svgNode(guide, "circle", { cy: y(fitted(fit.mean, years[i])), r: small ? 3.3 : 4.4,
            fill: blue, ...ring });
        };
        return chart;
      }
    };
  }

  function ages({ ageGroups: groups, histogram: { years } }) {
    const baseline = years.indexOf(1970);
    const youngAdults = groups.find(g => g.id === "18");
    const value = (g, i, relative) => g.mean[i] == null ? null : g.mean[i] - (relative ? g.mean[baseline] : 0);
    return {
      title: "The decline steepens around 1970 across age groups",
      get note() {
        return this.relative ? "Each group’s 1970 rating is set to zero. Select a group to see the 90% confidence interval for the change." :
          "Select an age group to see its fitted ratings and 90% confidence interval.";
      },
      source: "MovieLens 1M · Age groups rated different sets of films",
      selected: null,
      relative: false,
      get headers() {
        const headers = ["Release year", ...groups.map(g => g.label + (this.relative ? " (change in stars)" : ""))];
        const active = groups[this.selected];
        if (active) headers.push(active.label + " lower 90% CI", active.label + " upper 90% CI");
        return headers;
      },
      row(i) {
        const row = groups.map(g => fixed(value(g, i, this.relative), 3));
        const active = groups[this.selected];
        if (active) {
          const lower = this.relative ? active.changeLower : active.lower;
          const upper = this.relative ? active.changeUpper : active.upper;
          row.push(fixed(lower[i], 3), fixed(upper[i], 3));
        }
        return row;
      },
      draw(width, select) {
        const chart = this.relative
          ? axes(width, years, [-.86, .57], [-.8, -.6, -.4, -.2, 0, .2, .4], "Change in stars since 1970", { endLabels: true })
          : axes(width, years, [2.75, 4.08], [2.8, 3.1, 3.4, 3.7, 4], "Average rating", { endLabels: true });
        const { svg, x, y, top, bottom, small, line, label, band, curve } = chart;
        line(x(baseline), top, x(baseline), bottom, "#829cb0", 1.2).setAttribute("stroke-dasharray", "4 4");
        const active = groups[this.selected];
        if (active) {
          if (this.relative) band(active.changeLower, active.changeUpper, active.color);
          else band(active.lower, active.upper, active.color);
        }
        const segments = [];
        const order = groups.map((_, i) => i).filter(i => i !== this.selected);
        if (active) order.push(this.selected);
        for (const j of order) {
          const g = groups[j], muted = active && g !== active;
          const values = years.map((_, i) => value(g, i, this.relative));
          // Store the same line segments we draw, skipping years without a fit.
          for (let i = 1; i < values.length; i++) {
            if (values[i - 1] == null || values[i] == null) continue;
            segments.push({ group: j, x0: x(i - 1), y0: y(values[i - 1]),
              dx: chart.step, dy: y(values[i]) - y(values[i - 1]) });
          }
          const path = curve(values, g.color, g === active ? 2.8 : muted ? 1.45 : 1.9);
          if (g === youngAdults) {
            path.setAttribute("stroke-dasharray", small ? "4 3" : "6 4");
            path.setAttribute("stroke-linecap", "butt");
          }
          if (muted) path.setAttribute("opacity", .28);
          path.dataset.ageGroup = g.id;
        }
        if (!active) {
          const i = years.indexOf(1948);
          const captionY = y(this.relative ? -.47 : 3.02);
          line(x(i), y(value(youngAdults, i, this.relative)) + 4, x(i), captionY - 10, "#91a6b7");
          label(Math.max(x(i), x(0) + 58), captionY, "18–24-year-olds differ", muted,
            "middle", 500, small ? 10.5 : 12, paper);
        }

        // Work upward from the last year, in endpoint order, so leaders never cross.
        const last = years.length - 1;
        const endpoints = groups.map((g, i) => ({ g, i, cy: y(value(g, last, this.relative)) }))
          .sort((a, b) => b.cy - a.cy);
        const gap = small ? 24 : 19;
        const labelX = x(last) + (small ? 23 : 25);
        let limit = bottom - 5;
        for (const end of endpoints) {
          end.ly = Math.min(end.cy + (small ? 16 : 11), limit);
          limit = end.ly - gap;
        }
        svg.setAttribute("role", "group");
        svg.removeAttribute("tabindex");
        for (const { g, i, cy, ly } of endpoints.reverse()) {
          const faded = active && g !== active;
          svgNode(svg, "path", { d: `M${x(last)},${cy} L${labelX - 10},${ly} h6`,
            fill: "none", stroke: g.color, opacity: faded ? .32 : 1, "stroke-width": g === active ? 1.6 : 1.1 });
          const button = svgNode(svg, "g", { "data-age-label": g.id, role: "button", tabindex: 0,
            "aria-label": g.label, "aria-pressed": g === active });
          svgNode(button, "rect", { x: labelX - 4, y: ly - gap / 2, width: width - labelX + 4,
            height: gap, fill: "transparent" });
          const text = label(labelX, ly, g.label, g === active ? g.color : faded ? muted : ink,
            "start", g === active ? 750 : faded ? 450 : 600, small ? 11 : 12);
          button.append(text);
          button.onclick = e => {
            e.stopPropagation();
            select(i);
          };
          button.onkeydown = e => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              select(i);
            }
          };
        }
        // Click coordinates can be rounded to whole pixels even on a Retina display.
        let pointer;
        svg.onpointerup = e => { pointer = e; };
        svg.onclick = e => {
          const point = pointer && e.detail ? pointer : e;
          pointer = null;
          const { x: px, y: py } = new DOMPoint(point.clientX, point.clientY)
            .matrixTransform(svg.getScreenCTM().inverse());
          if (px < x(0) - 5 || px > x(last) + 5 || py < top || py > bottom + 4) return;
          let distance = 13, nearest = null;
          for (const { group, x0, y0, dx, dy } of segments) {
            const rx = px - x0, ry = py - y0;
            const t = clamp((rx * dx + ry * dy) / (dx * dx + dy * dy), 0, 1);
            const d = Math.hypot(rx - t * dx, ry - t * dy);
            if (d <= distance) { distance = d; nearest = group; }
          }
          if (nearest != null) select(nearest);
        };
        return chart;
      }
    };
  }

  function histogram({ histogram: { counts, total, years }, presentation }) {
    return {
      title: "Most ML-1M movies were released after 1989",
      note: "The catalog includes 3,846 films released between 1930 and 2000, including films with no ratings.",
      source: "MovieLens 1M · 3,846 movies",
      headers: ["Release year", "Movies", "Share of catalog"],
      row: i => [counts[i], fixed(counts[i] / total * 100, 1) + "%"],
      tooltip(tip, i) {
        tip.setAttribute("aria-label", String(years[i]));
        tip.textContent = counts[i] + (counts[i] === 1 ? " movie" : " movies");
      },
      draw(width) {
        const chart = axes(width, years, [0, 370], [0, 50, 100, 150, 200, 250, 300, 350], "Movies", { bars: true });
        const { svg, x, y, line, label, size, bottom, step } = chart;
        counts.forEach((n, i) => svgNode(svg, "rect", {
          x: x(i) - step * .41, y: y(n), width: step * .82, height: bottom - y(n),
          fill: years[i] < 1990 ? "#91aabd" : teal, "data-year": years[i], "data-count": n
        }));
        chart.showYear = yearBadge(chart, years, width);
        chart.barTop = i => y(counts[i]);
        chart.highlight = (guide, i) => svgNode(guide, "rect", {
          x: -step * .41, y: y(counts[i]), width: step * .82, height: bottom - y(counts[i]), fill: ink
        });
        line(x(10), y(57), x(10), y(109), "#7093ad");
        line(x(0), y(57), x(19), y(57), "#7093ad");
        for (const i of [0, 19]) line(x(i), y(57), x(i), y(46), "#7093ad");
        label(x(10), y(157), "1930–49", ink, "middle", 700, size, paper);
        label(x(10), y(157) + 19, Math.round(presentation.earlyMean) + " films a year", ink, "middle", 500, size - 1, paper);
        label(x(58), y(330), "1990–2000", teal, "end", 700, size, paper);
        label(x(58), y(330) + 19, fixed(presentation.recentShare * 100, 1) + "% of films", teal, "end", 600, size, paper);
        return chart;
      }
    };
  }

  function catalog({ catalog: { full, subset }, histogram: { years } }) {
    // Each view subtracts the two ratings at its own display precision.
    const gap = (i, digits = 2) => subset.mean[i] == null ? null :
      Number(fixed(subset.mean[i], digits)) - Number(fixed(full.mean[i], digits));
    return {
      title: "The apparent decline disappears in the full catalog",
      note: "Both curves use MovieLens 25M ratings. The numbers show the difference in stars.",
      source: "MovieLens 25M · The full catalog includes the smaller sample",
      keys: [["Also in 1M (3,830 films)", orange], ["Full catalog (26,035 films)", blue]],
      headers: ["Release year", "Also in 1M", "Full catalog", "Difference", "Films also in 1M", "All films"],
      row: i => [fixed(subset.mean[i], 3), fixed(full.mean[i], 3), signed(gap(i, 3), 3), subset.counts[i], full.counts[i]],
      detail(i) {
        return ["Also in 1M   " + fixed(subset.mean[i]) + "  ·  " + subset.counts[i] + " films",
          "Full catalog   " + fixed(full.mean[i]) + "  ·  " + full.counts[i] + " films",
          "Difference   " + signed(gap(i))];
      },
      draw(width) {
        const indices = [10, 30, 50, 60];
        const chart = axes(width, years, [2.85, 3.65], [3, 3.2, 3.4, 3.6], "Average rating",
          { compactTicks: [0, ...indices, years.length - 1] });
        const { svg, x, y, size, small, dot, line, label, band, curve } = chart;
        band(subset.mean, full.mean, "#a6bdcc", x, .2);
        // Look across the entire label width, including steep segments near 2000.
        function span(series, center, radius) {
          const lo = Math.max(0, Math.floor((center - radius - x(0)) / chart.step));
          const hi = Math.min(years.length - 1, Math.ceil((center + radius - x(0)) / chart.step));
          const points = series.mean.slice(lo, hi + 1).filter(v => v != null).map(y);
          return { top: Math.min(...points), bottom: Math.max(...points) };
        }
        function gapPosition(i, center, example = false) {
          const a = y(subset.mean[i]), b = y(full.mean[i]);
          const mid = (a + b) / 2;
          const margin = size * .8 + 3;
          const radius = size * 1.7;
          const red = span(subset, center, radius), blueLine = span(full, center, radius);
          const low = Math.max(red.bottom + margin, a + margin + 3);
          const high = Math.min(blueLine.top - margin, b - margin - 3);
          if (low <= high) return [center, clamp(mid, low, high)];
          // Keep each permanent example aligned with the year it describes.
          if (example) return [center, red.top - margin - 3];
          // At the narrow end of the gap, find clear space beside the two values.
          const side = center - size * 3.6;
          const ranges = [subset, full].map(s => span(s, side, radius));
          const above = Math.min(...ranges.map(r => r.top)) - margin;
          const below = Math.max(...ranges.map(r => r.bottom)) + margin;
          const fits = ranges.every(r => mid < r.top - margin || mid > r.bottom + margin);
          return [side, fits ? mid : mid - above < below - mid ? above : below];
        }
        const examples = svgNode(svg, "g", { "data-examples": "" });
        for (const i of indices) {
          const a = y(subset.mean[i]), b = y(full.mean[i]);
          examples.append(line(x(i), a, x(i), b, "#7794ab", 1.3),
            label(...gapPosition(i, x(i), true), signed(gap(i)), ink, "middle", 700, size, paper));
        }
        for (const [series, color] of [[full, blue], [subset, orange]]) {
          curve(series.mean, color, small ? 2.4 : 2.9);
          for (const i of indices) examples.append(dot(x(i), y(series.mean[i]), small ? 3.7 : 5, color));
        }
        svg.append(examples);
        chart.inline = true;
        chart.showYear = yearBadge(chart, years, width);
        chart.reset = () => examples.removeAttribute("visibility");
        chart.highlight = (guide, i) => {
          examples.setAttribute("visibility", "hidden");
          const a = subset.mean[i] == null ? null : y(subset.mean[i]);
          const b = y(full.mean[i]);
          const center = clamp(x(i), x(0) + size * 1.4, width - size * 1.6);
          const ranges = (a == null ? [full] : [subset, full]).map(s => span(s, center, size * 1.3));
          if (a != null) {
            guide.append(line(0, a, 0, b, ink, 1.6));
            const [gx, gy] = gapPosition(i, center);
            guide.append(label(gx - x(i), gy, signed(gap(i)),
              ink, "middle", 750, size + 1, paper));
          }
          for (const [series, color, pos, above] of [
            [subset, orange, a, a <= b], [full, blue, b, a == null || b < a]
          ]) {
            if (pos == null) continue;
            const labelY = above ? Math.min(...ranges.map(r => r.top)) - size - 3
              : Math.max(...ranges.map(r => r.bottom)) + size + 3;
            guide.append(dot(0, pos, 5, color),
              label(center - x(i), labelY, fixed(series.mean[i]), color, "middle", 700, size, paper));
          }
        };
        return chart;
      }
    };
  }

  function inspect(chart, spec, years, tip) {
    const { svg, x, top, bottom, step } = chart;
    const guide = svgNode(svg, "g", { "data-guide": "", "pointer-events": "none", visibility: "hidden" });
    let index = 0, keyboard = false;
    function hide() {
      chart.reset?.();
      chart.showYear?.();
      guide.setAttribute("visibility", "hidden");
      tip.hidden = true;
    }
    function show(i) {
      if (!tip.hidden && i === index) return;
      index = clamp(i, 0, years.length - 1);
      const px = x(index);
      guide.replaceChildren();
      guide.setAttribute("transform", `translate(${px} 0)`);
      chart.highlight(guide, index);
      chart.showYear?.(index);
      guide.setAttribute("visibility", "visible");
      if (spec.tooltip) spec.tooltip(tip, index);
      else tip.textContent = [years[index], ...spec.detail(index)].join("\n");
      tip.hidden = false;
      if (chart.inline) return;
      const width = svg.getBoundingClientRect().width;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let left = clamp(px + w + 12 > width ? px - w - 12 : px + 12, 0, width - w);
      const marks = guide.getBBox();
      let tipY = marks.y - h - 8;
      if (!chart.barTop) {
        const below = marks.y + marks.height + 12;
        const above = marks.y - h - 12;
        if (below + h <= bottom || above >= top) {
          left = clamp(px - w / 2, x(0), width - w);
          tipY = bottom - below >= above + h - top ? below : above;
        } else {
          tipY = marks.y + (marks.height - h) / 2;
        }
      } else if (left < px + 9 && left + w > px - 9) {
        tipY = marks.y > h + 10 ? marks.y - h - 10 : marks.y + marks.height + 10;
      }
      tip.style.left = left + "px";
      tip.style.top = clamp(tipY, 0, svg.clientHeight - h) + "px";
    }
    function pointAt(e) {
      const bounds = svg.getBoundingClientRect();
      const i = Math.round((e.clientX - bounds.left - x(0)) / step);
      const py = e.clientY - bounds.top;
      if (i < 0 || i >= years.length || py < top || py > bottom + 4) return;
      if (chart.barTop && py < chart.barTop(i) - (e.pointerType === "touch" ? 10 : 0)) return;
      return i;
    }
    svg.onpointermove = e => {
      if (e.pointerType === "touch") return;
      keyboard = false;
      const point = pointAt(e);
      if (point != null) show(point);
      else hide();
    };
    svg.onpointerleave = e => { if (!keyboard && e.pointerType !== "touch") hide(); };
    svg.onclick = e => {
      keyboard = false;
      const point = pointAt(e);
      if (point == null || (point === index && !tip.hidden)) hide();
      else show(point);
    };
    svg.onblur = hide;
    svg.onpointercancel = hide;
    svg.onfocus = () => { if (svg.matches(":focus-visible")) { keyboard = true; show(index); } };
    svg.onkeydown = e => {
      if (e.target !== svg) return;
      const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: years.length - 1 };
      if (e.key in next) {
        e.preventDefault();
        keyboard = true;
        show(next[e.key]);
      } else if (e.key === "Escape") hide();
    };
  }

  // For a custom selection, export the current curves, including the active scale.
  async function saveAgeChart(svg, spec) {
    const copy = svg.cloneNode(true);
    const { width, height } = svg.viewBox.baseVal;
    copy.setAttribute("width", width);
    copy.setAttribute("height", height);
    const image = new Image();
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" }));
    try {
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      const scale = Math.max(2, 1600 / width);
      const top = width < 530 ? 95 : 72;
      canvas.width = (width + 40) * scale;
      canvas.height = (height + top + 54) * scale;
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width + 40, height + top + 54);
      ctx.translate(20, 0);
      ctx.fillStyle = ink;
      ctx.font = "bold 20px system-ui";
      if (width < 530) {
        ctx.fillText("The decline steepens around", 0, 30, width);
        ctx.fillText("1970 across age groups", 0, 54, width);
      } else ctx.fillText(spec.title, 0, 32, width);
      ctx.font = "14px system-ui";
      const measure = spec.relative ? "Change from 1970" : "Fitted ratings";
      ctx.fillText(measure + (spec.selected == null ? "" : " · 90% CI for selected group"), 0, top - 18, width);
      ctx.drawImage(image, 0, top);
      ctx.fillStyle = muted;
      ctx.fillText("MovieLens 1M · stanichor.net · Nov 2026", 0, top + height + 33, width);
      const link = document.createElement("a");
      link.download = "movielens-ratings-by-viewer-age.png";
      link.href = canvas.toDataURL();
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function render(root, spec, years) {
    const fallback = root.querySelector("img");
    const sheet = html(root, "div", "release-sheet");
    try {
      const content = html(sheet, "div", "release-content");
      const heading = html(content, "div", "release-heading", spec.title);
      const save = html(heading, "button", "release-save");
      save.title = "Download PNG";
      save.setAttribute("aria-label", "Download " + spec.title + " as PNG");
      save.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';
      const note = html(content, "div", "release-note", spec.note);
      const age = root.dataset.mediaTaste === "age-groups";
      const legend = spec.keys && html(content, "div", "release-legend");
      function select(i) {
        spec.selected = spec.selected === i ? null : i;
        draw();
        table();
      }
      spec.keys?.forEach(([name, color, type]) => {
        const item = html(legend, "span");
        item.style.setProperty("--tone", color);
        html(item, "span", "release-key " + (type || ""));
        item.append(name);
      });
      if (age) {
        const toggle = html(content, "label", "release-toggle");
        const checkbox = html(toggle, "input");
        checkbox.type = "checkbox";
        toggle.append("Relative to 1970");
        checkbox.onchange = () => {
          spec.relative = checkbox.checked;
          note.textContent = spec.note;
          draw();
          table();
        };
      }
      const stage = html(content, "div", "release-stage");
      const tip = html(stage, "div", "release-tip");
      tip.hidden = true;
      tip.setAttribute("role", "status");
      const credit = html(content, "div", "release-credit");
      html(credit, "span", "", spec.source);
      html(credit, "b", "", "stanichor.net · Nov 2026");
      let width;
      function draw() {
        width = Math.round(stage.clientWidth);
        if (!width) return;
        const focused = stage.contains(document.activeElement) && document.activeElement.dataset.ageLabel;
        const chart = spec.draw(width, select);
        chart.svg.setAttribute("aria-label", (spec.relative ? spec.note : fallback.alt) +
          (age ? " Select an age label to highlight its curve." : " Use the left and right arrow keys to inspect release years."));
        tip.hidden = true;
        stage.replaceChildren(chart.svg, tip);
        if (!age) inspect(chart, spec, years, tip);
        if (focused) chart.svg.querySelector(`[data-age-label="${focused}"]`).focus({ preventScroll: true });
      }
      function table() {
        window.chartData?.table(credit, spec.title, spec.headers,
          () => years.map((year, i) => [year, ...spec.row(i)]));
      }
      save.onclick = async () => {
        if (age && (spec.relative || spec.selected != null)) {
          try {
            await saveAgeChart(stage.querySelector("svg"), spec);
          } catch (error) {
            console.warn("MovieLens export failed", error);
            tip.textContent = "Could not save this view. Please try again.";
            tip.hidden = false;
          }
        } else {
          const link = document.createElement("a");
          link.download = "";
          link.href = fallback.src;
          link.click();
        }
      };
      draw();
      table();
      new ResizeObserver(() => { if (stage.clientWidth !== width) draw(); }).observe(stage);
      root.setAttribute("aria-label", spec.title);
      root.dataset.mediaLoaded = "true";
      for (const child of [...root.children]) {
        if (child !== sheet) child.remove();
      }
    } catch (error) {
      sheet.remove();
      console.warn("MovieLens interactive unavailable", error);
    }
  }

  const charts = { overall, "age-groups": ages, histogram, catalog };
  fetch(document.currentScript.dataset.src).then(response => {
    if (!response.ok) throw new Error("MovieLens data unavailable");
    return response.json();
  }).then(data => {
    const years = data.histogram.years;
    if (years.length !== 71 || years[0] !== 1930 || years.at(-1) !== 2000 ||
        data.ageGroups.length !== 7 || data.histogram.counts.reduce((a, b) => a + b) !== data.histogram.total) {
      throw new Error("Unexpected MovieLens data");
    }
    for (const root of document.querySelectorAll("[data-media-taste]")) {
      render(root, charts[root.dataset.mediaTaste](data), years);
    }
  }).catch(error => console.warn("Using static MovieLens charts", error));
})();
