/* Analyse d'une vente dictée, sans IA ni réseau. Comprend le français, l'anglais
   et les nombres / mots courants du wolof, même mélangés dans la même phrase.
   parse("ñaar sac raphia 5000 francs, payé en Wave", produits)
   -> {items:[{name,category,qty,price,known}], pay:"wave", cur:"XOF", lang:"wo"} */
(function (root) {
  const strip = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const stem = w => w.length > 3 ? w.replace(/(aux)$/, 'al').replace(/[sx]$/, '') : w;

  /* ---------- nombres en lettres (fr / en / wolof) ---------- */
  const UNITS = {
    // français
    zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
    // anglais
    one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    // wolof (ñ devient n une fois les accents retirés)
    benn: 1, naar: 2, naari: 2, nett: 3, netti: 3, neent: 4, neenti: 4, juroom: 5, juromm: 5
  };
  const MULT = { cent: 100, cents: 100, hundred: 100, teemeer: 100, teemeeri: 100, temeer: 100, mille: 1000, thousand: 1000, junni: 1000, junniy: 1000, million: 1e6, millions: 1e6 };
  const TENS = { fukk: 10, fukki: 10 };
  const isNum = w => w in UNITS || w in MULT || w in TENS;
  const CONNECT = { et: p => /^(vingt|trente|quarante|cinquante|soixante)$/.test(p), and: p => p in MULT, ak: p => p in TENS || p in MULT };
  const connectNext = { et: n => /^(un|une|onze)$/.test(n), and: n => isNum(n), ak: n => isNum(n) };

  function wordsToNum(ws) {
    let total = 0, hund = 0, small = 0;
    for (const w of ws) {
      if (w in CONNECT) continue;
      if (w in TENS) { small = (small || 1) * 10; continue; }
      if (w === 'cent' || w === 'cents' || w === 'hundred' || /^te+me+ri?$/.test(w)) { hund += (small || 1) * 100; small = 0; continue; }
      if (w in MULT) { total += ((hund + small) || 1) * MULT[w]; hund = 0; small = 0; continue; }
      const v = UNITS[w];
      if (v === 20 && small % 100 === 4 && /^vingts?$/.test(w)) { small = small - 4 + 80; continue; } // quatre-vingt
      small += v;
    }
    return total + hund + small;
  }

  function numberize(t) {
    const toks = t.replace(/(\D)-(\D)/g, '$1 $2').split(/\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < toks.length;) {
      const w = strip(toks[i]);
      if (isNum(w)) {
        let j = i; const run = [];
        while (j < toks.length) {
          const x = strip(toks[j]);
          if (isNum(x)) { run.push(x); j++; continue; }
          if (x in CONNECT && run.length && CONNECT[x](run[run.length - 1]) && j + 1 < toks.length && connectNext[x](strip(toks[j + 1]))) { run.push(x); j++; continue; }
          break;
        }
        out.push(String(wordsToNum(run))); i = j;
      } else { out.push(toks[i]); i++; }
    }
    return out.join(' ');
  }

  /* ---------- paiement, devise, langue ---------- */
  const PAYRE = {
    wave: /\b(wave|waves|ouave|oueve|weve|wev|ouev|wayve)\b/,
    om: /\b(orange money|orange|om|o\.m)\b/,
    carte: /\b(carte bancaire|carte bleue|carte|cb|sans contact|visa|mastercard|terminal|card|credit card|debit card|tpe)\b/,
    cash: /\b(especes?|cash|liquide|billets?|en main propre|xaalis loxo|xaalis)\b/
  };
  function payGuess(t) { t = strip(t); for (const k of ['wave', 'om', 'carte', 'cash']) if (PAYRE[k].test(t)) return k; return ''; }

  // devise -> mots qui la désignent (dans un texte sans accents)
  const CURWORDS = {
    XOF: 'f cfa|fcfa|cfa|xof|francs?|derem|dorom|deureum|balles?|f',
    EUR: 'euros?|eur|€',
    USD: 'dollars?|usd|\\$',
    GBP: 'livres?|pounds?|gbp|£',
    MGA: 'ariary|mga|ar',
    MAD: 'dirhams?|mad',
    GNF: 'francs? guineens?|gnf',
    CAD: 'dollars? canadiens?|cad',
    CHF: 'francs? suisses?|chf'
  };
  const CURRE = Object.fromEntries(Object.entries(CURWORDS).map(([k, v]) => [k, new RegExp('(^|[\\s\\d])(' + v + ')(?=$|[\\s,.;!?])')]));
  const ALLCUR = Object.values(CURWORDS).join('|');
  function curGuess(t) {
    t = strip(t);
    for (const k of ['CHF', 'GNF', 'CAD']) if (CURRE[k].test(t)) return k;
    for (const k of ['EUR', 'USD', 'GBP', 'MGA', 'MAD', 'XOF']) if (CURRE[k].test(t)) return k;
    return '';
  }

  const LANGWORDS = {
    fr: 'le la les des du un une deux trois et pour paye payee espece especes vendu sac francs euros carte cinq mille cent avec en par',
    en: 'the a an and for paid with by sold bag bags one two three five hundred thousand dollars pounds card each at',
    wo: 'benn naar nett neent juroom fukk teemeer junni ak ci bi yi la dafa jend jaay fey xaalis derem waaw jerejef nanga def mangi'
  };
  const LANGSETS = Object.fromEntries(Object.entries(LANGWORDS).map(([k, v]) => [k, new Set(v.split(' '))]));
  function detectLang(text) {
    const ws = strip(text).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    const score = { fr: 0, en: 0, wo: 0 };
    for (const w of ws) for (const k in LANGSETS) if (LANGSETS[k].has(w)) score[k] += k === 'wo' ? 1.5 : 1;
    const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
    return best[1] >= 1 ? best[0] : '';
  }

  /* ---------- catégories ---------- */
  const CAT_HINTS = [
    ['Sacs', /\b(sac|sacoche|pochette|panier|cabas|trousse|porte.?monnaie|bourse|bag|basket|purse|pouch)/],
    ['Vêtements', /\b(pagne|lamba|wax|robe|chemise|jupe|pantalon|boubou|tunique|veste|haut|top|t.?shirt|foulard|echarpe|chapeau|casquette|bob|turban|ensemble|kimono|dress|shirt|skirt|scarf|hat|mbubb|serr|musoor)/],
    ['Bijoux', /\b(collier|bracelet|bague|boucle|pendentif|perle|broche|bijou|chaine|necklace|ring|earring|jewel)/],
    ['Maison', /\b(nappe|coussin|set de table|rideau|plaid|tapis|napperon|serviette|torchon|corbeille|vase|bougie|cadre|tableau|statue|sculpture|bol|cushion|tablecloth|rug|candle)/],
    ['Épicerie', /\b(vanille|epice|poivre|cannelle|girofle|cafe|the|huile|miel|confiture|savon|baume|vanilla|spice|pepper|honey|soap|oil)/],
    ['Accessoires', /\b(porte.?cle|eventail|lunette|ceinture|barrette|chouchou|bandeau|magnet|keychain|fan|belt)/]
  ];
  function guessCategory(name, userCats) {
    const n = strip(name);
    // les catégories de la vendeuse passent avant les miennes
    if (userCats) for (const c of userCats) {
      const cn = strip(c);
      if (cn.length > 2 && (n === cn || n.includes(cn) || cn.includes(n))) return c;
    }
    for (const [c, re] of CAT_HINTS) if (re.test(n)) return c;
    return 'Divers';
  }
  const hasCatHint = n => CAT_HINTS.some(([, re]) => re.test(strip(n)));

  /* ---------- mots à ignorer ---------- */
  // bruits de conversation : ce qui ne parle ni de produit, ni de prix, ni de paiement
  const FILLER = [
    'euh', 'heu', 'hum', 'hmm', 'bah', 'ben', 'bon', 'alors', 'voila', 'voici', 'ok', 'okay', 'oui', 'non', 'merci', 'merci beaucoup', 'bonjour', 'bonsoir', 'au revoir', 'salut',
    'attends', 'attendez', 'attend', 'madame', 'monsieur', 'tata', 'tonton', 'ma cherie', 'mon frere', 'ma soeur', 's il vous plait', 's il te plait', 'svp', 'd accord', 'hein', 'quoi', 'genre', 'en fait', 'du coup',
    'c est bon', 'tiens', 'regarde', 'ecoute', 'vas y', 'allez', 'yes', 'no', 'thanks', 'thank you', 'please', 'hello', 'wait', 'uh', 'um', 'well', 'so', 'like',
    'waaw', 'deedeet', 'jerejef', 'jamm', 'salam', 'salaam', 'nanga def', 'mangi fi', 'baax na', 'waaye', 'kon', 'mangi', 'yaay', 'baay', 'sama', 'xarit'
  ];
  const FILLRE = new RegExp('(^|\\s)(' + FILLER.map(f => f.replace(/ /g, '\\s')).sort((a, b) => b.length - a.length).join('|') + ')(?=\\s|$)', 'g');

  const STOP = new Set(('euro euros eur € franc francs fcfa cfa f xof derem ariary ar dollar dollars usd livre livres pound pounds a au aux pour chacun chacune chaque piece pieces la l unite paye payee payes payees paie paiement regle en par avec le les des de du d j ai vendu vendus vendue vendues vend vente cliente client elle il pris prend achete total fait ca ce cet cette c est '
    + 'the an of at for each paid pay with by sold sell i we it is in piece pieces total and '
    + 'ci bi yi ak ag dafa jend jaay fey ma na nga mu ba ko '
    + 'wave orange money om especes espece cash liquide carte bancaire cb sans contact monnaie billet card').split(' '));
  const CUTW = new Set('qui que qu parce car mais quand si lorsque elle il ils elles on tu je nous vous lui leur mon ma mes ton ta tes son ses notre votre leurs ici la-bas maintenant aujourd hier demain because but who that she he they you my your his her today when'.split(' '));
  const TIMEW = new Set('heure heures h minute minutes min seconde secondes jour jours an ans annee annees mois semaine semaines fois hour hours year years day days time times'.split(' '));
  const KEEP_S = new Set('tapis bas gris souris anis ananas mais bois jus pays fois prix vis puis cles porte-cles corps bras velours lilas cabas dress'.split(' '));
  const tokens = s => strip(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w)).map(stem);

  function matchProduct(name, products) {
    const nt = tokens(name); if (!nt.length) return null;
    let best = null, bestScore = 0;
    for (const p of products) {
      const pt = tokens(p.name); if (!pt.length) continue;
      const common = pt.filter(w => nt.includes(w)).length;
      const score = common / Math.max(pt.length, nt.length) + (common === pt.length ? 0.3 : 0);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return bestScore >= 0.5 ? best : null;
  }

  const capF = s => s.charAt(0).toUpperCase() + s.slice(1);
  const CURTAIL = '(?:' + ALLCUR + ')';

  function parse(text, products) {
    // noms des catégories déjà créées par la vendeuse (pour les respecter)
    const userCats = [...new Set((products || []).map(p => p && p.category).filter(Boolean))];
    products = products || [];
    const lang = detectLang(text);
    let t = ' ' + String(text).toLowerCase().replace(/[’`]/g, "'") + ' ';
    const pay = payGuess(t);
    let cur = curGuess(t);
    // bruits de conversation
    t = t.replace(/[?!;:…]+/g, ' , ').replace(/\.(?=\s|$)/g, ' , ');
    t = ' ' + strip(t).replace(/'/g, ' ').replace(FILLRE, ' ').replace(FILLRE, ' ') + ' ';
    // phrase de paiement (où qu'elle soit dans la phrase)
    t = t.replace(/(?<![a-z])(?:(?:paye(?:e|es|s)?|regle(?:e|es|s)?|paid|pay(?:ed)?|fey(?:e)?|paiement)\s+)?(?:(?:en|par|avec|via|by|with|in|ci|ak)\s+)?(orange money|carte bancaire|carte bleue|sans contact|credit card|debit card|wave|waves|ouave|om|especes?|cash|liquide|carte|cb|card|xaalis)\b/g, ' , ');
    // nombres écrits en chiffres : 10 000 / 2.500 / 2,500 / 5k / 2500f
    t = t.replace(/(\d)\s*€/g, '$1 €').replace(/\$\s*(\d+(?:[.,]\d+)?)/g, '$1 dollars');
    t = t.replace(/\b\d{1,3}(?:[ .\u00a0\u202f]\d{3})+(?![\d.])/g, m => m.replace(/\D/g, ''));
    t = t.replace(/\b\d{1,3}(?:,\d{3})+(?!\d)/g, m => m.replace(/\D/g, ''));
    t = t.replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2');
    t = t.replace(/(\d+(?:\.\d+)?)\s*k\b/g, (m, n) => String(Math.round(+n * 1000)));
    t = t.replace(/(\d)(f|fcfa|cfa|frs?)\b/g, '$1 fcfa');
    t = numberize(t);
    // 25 euros 50 -> 25.50
    t = t.replace(/(\d+)\s+(euros?|€|dollars?)\s+(\d{1,2})(?!\d)/g, '$1.$3 $2');
    // dërëm (1 dërëm = 5 F CFA)
    t = t.replace(/(\d+(?:\.\d+)?)\s*(derem|dorom|deureum|dereme)\b/g, (m, n) => { cur = cur || 'XOF'; return (+n * 5) + ' fcfa'; });
    if (/\b(derem|dorom)\b/.test(t)) cur = 'XOF';

    const parts = t.split(/\s(?:,|et|puis|plus|ainsi que|aussi|and|then|also|ak)\s|\s,|,\s/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const items = [];
    const CUR_RE = new RegExp('^' + CURTAIL + '$');
    for (const p of parts) {
      let qty = 1, price = 0, isTotal = false, hasQty = false;
      let rest = p;
      const lead = rest.match(new RegExp('^(?:(?:j ai |on a |i |we )?(?:vendu|sold|jaay na|jaay) )?(?:les? |la |the )?(\\d+(?:\\.\\d+)?)\\s+(?!\\d|' + CURTAIL + '(?:\\s|$))'));
      if (lead) { qty = Math.max(1, Math.round(+lead[1])); hasQty = true; rest = rest.slice(lead[0].length); }
      else {
        const mid = rest.match(new RegExp('(?:^|\\s)(\\d{1,2})\\s+(?!\\d|' + CURTAIL + '(?:\\s|$)|(?:a|au|pour|de|chacun|chacune|piece|each|fois|heures?|h|ans?|minutes?|jours?)(?:\\s|$))(?=[a-z])'));
        if (mid && +mid[1] > 0 && +mid[1] <= 50) {
          const before = rest.slice(0, mid.index).trim();
          const bk = before && matchProduct(before, products);
          if (!bk) { qty = +mid[1]; hasQty = true; rest = rest.slice(mid.index + mid[0].length); }
        }
      }
      const pm = rest.match(new RegExp('(?:\\b(a|au prix de|pour|for|at|de|chacun|chacune|piece|each|ci)\\s+)?(\\d+(?:\\.\\d+)?)\\s*(' + CURTAIL + ')?(?:\\s+(piece|chacun|chacune|l unite|la piece|each|le tout|en tout|in total|total|les \\d+))?\\s*$'));
      const anyNum = rest.match(/(\d+(?:\.\d+)?)(?!.*\d)/);
      if (pm) { price = +pm[2]; if (/^(pour|for)$/.test(pm[1] || '') || /tout|total|les \d+/.test(pm[4] || '')) isTotal = true; rest = rest.slice(0, pm.index); }
      else if (anyNum) { price = +anyNum[1]; rest = rest.replace(anyNum[0], ' '); }
      // "5000 le boubou" : un grand nombre au début est un prix, pas une quantité
      if (!price && qty > 50) { price = qty; qty = 1; hasQty = false; }
      if (isTotal && qty > 1) price = Math.round(price / qty * 100) / 100;
      const isStop = w => STOP.has(w.replace(/[^a-z0-9€$£-]/g, '')) || CUR_RE.test(w);
      let ws = rest.replace(/\d+(?:\.\d+)?/g, ' ').split(/\s+/).filter(Boolean);
      while (ws.length && isStop(ws[0])) ws.shift();
      while (ws.length && isStop(ws[ws.length - 1])) ws.pop();
      ws = ws.filter(w => !CUR_RE.test(w));
      if (qty > 1) ws = ws.map(w => /[^s][sx]$/.test(w) && w.length > 3 && !KEEP_S.has(w) ? w.slice(0, -1) : w);
      const cut = ws.findIndex((w, i) => i > 0 && CUTW.has(w));
      if (cut > 0) ws = ws.slice(0, cut);
      while (ws.length && isStop(ws[ws.length - 1])) ws.pop();
      if (ws.length > 5 && !matchProduct(ws.join(' '), products)) ws = ws.slice(-5);
      let name = ws.join(' ').trim();
      const known = name ? matchProduct(name, products) : null;
      // prix dit seul après une pause : on le rattache au produit précédent
      const prev = items[items.length - 1];
      if (!name && price && prev && !prev.spoken) { prev.price = price; prev.spoken = true; continue; }
      if (!name) continue;
      if (ws.every(w => TIMEW.has(w))) continue;
      // un bout de phrase sans chiffre ni produit connu, c'est du bruit (conversation, voisins…)
      if (!known && !hasQty && !price && !hasCatHint(name)) continue;
      const spoken = !!price;
      if (known && !price) price = known.price || 0;
      // on garde le nom tel qu'il a été dit, avec ses accents
      const nice = known ? known.name : restoreAccents(name, text);
      items.push({ name: known ? nice : capF(nice), category: known ? known.category : guessCategory(name, userCats), qty, price, known: !!known, spoken, cur: known && !cur && !spoken ? known.cur : undefined });
    }
    return { items, pay, cur, lang };
  }

  // retrouve dans le texte d'origine les mots avec leurs accents
  function restoreAccents(name, original) {
    const map = {};
    for (const w of String(original).toLowerCase().split(/[^\p{L}\p{N}'-]+/u)) if (w) map[strip(w)] = w;
    for (const [k, v] of Object.entries(map)) if (k.includes('-')) { const sp = k.replace(/-/g, ' '); if ((' ' + name + ' ').includes(' ' + sp + ' ')) name = (' ' + name + ' ').replace(' ' + sp + ' ', ' ' + v + ' ').trim(); }
    return name.split(' ').map(w => map[w] || map[w + 's'] && map[w + 's'].replace(/s$/, '') || map[w + 'x'] && map[w + 'x'].replace(/x$/, '') || w).join(' ');
  }

  const api = { parse, payGuess, curGuess, detectLang, matchProduct, guessCategory, numberize, strip };
  if (typeof module !== 'undefined') module.exports = api; else root.Parse = api;
})(this);
