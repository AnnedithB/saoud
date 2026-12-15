/**
 * A picture of what is on screen right now, so the real page can become a physical sheet: boxes,
 * borders, text (word by word at its laid-out position), canvases, images and inline SVG. It is a
 * faithful-enough likeness, not a browser screenshot: gradients and shadows are skipped, and the sheet
 * is re-graded to engraved copper within a few frames of being shown.
 */

const SKIP = '.rift, .forge, .cameo, script, style, noscript, template, [hidden], .sr-only';

function visible(s: CSSStyleDeclaration) {
  return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05;
}

const clear = (c: string) => c === 'transparent' || /^rgba\([^)]*,\s*0(\.0+)?\)$/.test(c);

const SVG_PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor', 'display', 'paint-order'];

async function drawSvg(g: CanvasRenderingContext2D, svg: SVGSVGElement, r: DOMRect) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll<SVGElement>('*')];
  const to = [copy, ...copy.querySelectorAll<SVGElement>('*')];
  if (from.length > 600) return;
  for (let i = 0; i < from.length; i++) {
    const s = getComputedStyle(from[i]);
    to[i].setAttribute('style', SVG_PROPS.map((p) => `${p}:${s.getPropertyValue(p)}`).join(';'));
  }
  copy.setAttribute('width', String(r.width));
  copy.setAttribute('height', String(r.height));
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await img.decode().catch(() => {});
  if (img.complete && img.naturalWidth) g.drawImage(img, r.left, r.top, r.width, r.height);
}

function drawText(g: CanvasRenderingContext2D, node: Text, s: CSSStyleDeclaration, range: Range) {
  const text = node.textContent ?? '';
  if (!text.trim()) return;
  g.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  g.fillStyle = s.color;
  g.textBaseline = 'middle';
  g.direction = s.direction === 'rtl' ? 'rtl' : 'ltr';
  g.textAlign = g.direction === 'rtl' ? 'right' : 'left';
  if ('letterSpacing' in g) g.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
  const upper = s.textTransform === 'uppercase';
  const words = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = words.exec(text))) {
    range.setStart(node, m.index);
    range.setEnd(node, m.index + m[0].length);
    const r = range.getClientRects()[0];
    if (!r || r.bottom < 0 || r.top > window.innerHeight || !r.width) continue;
    const word = upper ? m[0].toUpperCase() : m[0];
    g.fillText(word, g.direction === 'rtl' ? r.right : r.left, r.top + r.height / 2);
  }
}

/** Capture the viewport. `scale` is canvas px per CSS px. */
export async function capturePage(scale: number): Promise<HTMLCanvasElement> {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * scale);
  cv.height = Math.round(H * scale);
  const g = cv.getContext('2d')!;
  g.scale(scale, scale);
  const bg = getComputedStyle(document.body).backgroundColor;
  g.fillStyle = clear(bg) ? '#0e1110' : bg;
  g.fillRect(0, 0, W, H);

  const range = document.createRange();
  const later: Element[] = []; // sticky and fixed layers are painted last, as the browser does
  const waits: (() => Promise<void>)[] = [];
  const deadline = performance.now() + 60;

  const walk = (el: Element, floating: boolean) => {
    if (el.matches(SKIP) || performance.now() > deadline + 200) return;
    const s = getComputedStyle(el);
    if (!visible(s)) return;
    if (!floating && (s.position === 'fixed' || s.position === 'sticky')) {
      later.push(el);
      return;
    }
    const r = el.getBoundingClientRect();
    const onScreen = r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
    // a whole branch well outside the screen has nothing to show: do not walk it
    if (!floating && r.height > 0 && r.width > 0 && (r.top > H + 200 || r.bottom < -200)) return;
    if (onScreen && r.width > 0 && r.height > 0) {
      if (!clear(s.backgroundColor)) {
        g.fillStyle = s.backgroundColor;
        g.fillRect(r.left, r.top, r.width, r.height);
      }
      // buttons draw their fill or their outline on ::before, so the box itself looks empty
      const before = el.matches('.btn, .pf-cta-face') ? getComputedStyle(el, '::before') : null;
      if (before && before.content !== 'none' && before.position === 'absolute' && before.top === '0px' && before.left === '0px' && parseFloat(before.width) > r.width * 0.9) {
        if (!clear(before.backgroundColor)) {
          g.fillStyle = before.backgroundColor;
          if (before.clipPath === 'none') g.fillRect(r.left, r.top, r.width, r.height);
          else {
            // the finger-post shape of the solid button
            const tip = 12;
            g.beginPath();
            g.moveTo(r.left, r.top);
            g.lineTo(r.right - tip, r.top);
            g.lineTo(r.right, r.top + r.height / 2);
            g.lineTo(r.right - tip, r.bottom);
            g.lineTo(r.left, r.bottom);
            g.closePath();
            g.fill();
          }
        } else if (parseFloat(before.borderTopWidth) > 0 && !clear(before.borderTopColor)) {
          g.strokeStyle = before.borderTopColor;
          g.lineWidth = 1;
          g.strokeRect(r.left + 0.5, r.top + 0.5, r.width - 1, r.height - 1);
        }
      }
      const sides: [string, string, number, number, number, number][] = [
        [s.borderTopWidth, s.borderTopColor, r.left, r.top, r.width, 1],
        [s.borderBottomWidth, s.borderBottomColor, r.left, r.bottom - 1, r.width, 1],
        [s.borderLeftWidth, s.borderLeftColor, r.left, r.top, 1, r.height],
        [s.borderRightWidth, s.borderRightColor, r.right - 1, r.top, 1, r.height],
      ];
      for (const [w, c, x, y, bw, bh] of sides) {
        const px = parseFloat(w);
        if (px > 0 && !clear(c)) {
          g.fillStyle = c;
          g.fillRect(x, y, bw === 1 ? px : bw, bh === 1 ? px : bh);
        }
      }
      if (el instanceof HTMLCanvasElement && el.width > 1) {
        try {
          g.drawImage(el, r.left, r.top, r.width, r.height);
        } catch {
          /* a lost canvas is simply left out */
        }
      } else if (el instanceof HTMLImageElement && el.complete && el.naturalWidth) {
        g.drawImage(el, r.left, r.top, r.width, r.height);
      } else if (el instanceof SVGSVGElement) {
        waits.push(() => drawSvg(g, el, r));
        return;
      }
    }
    for (const n of el.childNodes) {
      if (n.nodeType === Node.TEXT_NODE && onScreen) drawText(g, n as Text, s, range);
      else if (n instanceof Element) walk(n, floating);
    }
  };

  for (const child of document.body.children) walk(child, false);
  // SVGs decode asynchronously; do not hold the transition for them for long
  await Promise.race([Promise.all(waits.map((f) => f())), new Promise((r) => setTimeout(r, 90))]);
  for (const el of later) walk(el, true);
  return cv;
}
