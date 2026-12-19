/* Shared estimate engine. Runs in the browser (live calculator) AND on the server (so the
   price saved with a quote can never be tampered with by the client). UMD module. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CWSCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function estimate(P, inp) {
    inp = inp || {};
    const pick = (group, key, name) => {
      if (!has(group, key)) throw new Error('Invalid ' + name);
      return group[key];
    };
    const t = pick(P.types, inp.type, 'website type');
    const cx = pick(P.complexity, inp.cx, 'complexity');
    const dom = pick(P.domain, inp.dom, 'domain option');
    const host = pick(P.hosting, inp.host, 'hosting option');
    const mt = pick(P.maint, inp.mt, 'maintenance plan');
    const pages = Math.min(50, Math.max(1, Math.floor(Number(inp.pages)) || 1));
    const keys = Array.isArray(inp.features) ? [...new Set(inp.features)] : [];
    const feats = keys.map((k) => pick(P.features, k, 'feature'));

    const extra = Math.max(0, pages - P.freePages);
    const extraCost = extra * P.perPage;
    const design = Math.round((t.p + extraCost) * (cx.m - 1));
    const fx = feats.reduce((s, f) => s + f.p, 0);
    const oneTime = t.p + extraCost + design + fx + dom.p + host.p;
    const days = Math.ceil(
      (t.d + extra * 0.5 + feats.reduce((s, f) => s + f.d, 0)) * (1 + (cx.m - 1) / 2)
    );
    const lines = [
      [t.l, t.p],
      ['Extra pages (' + extra + ')', extraCost],
      [cx.l, design],
      ['Features', fx],
      ['Domain help', dom.p],
      ['Hosting setup', host.p],
    ].filter((r) => r[1] > 0);
    return {
      input: { type: inp.type, pages, cx: inp.cx, features: keys, dom: inp.dom, host: inp.host, mt: inp.mt },
      summary: { type: t.l, pages, design: cx.l, features: feats.map((f) => f.l), maintenance: mt.l },
      lines,
      oneTime,
      monthly: mt.p,
      days,
    };
  }

  function money(n, cur, rates, syms) {
    const v = Math.round(n * (rates[cur] || 1));
    return (syms[cur] || '') + v.toLocaleString('en-US');
  }

  return { estimate, money };
});
