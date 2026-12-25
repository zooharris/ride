/**
 * The word check (Build 1): every passage a rider can read, or the coach is sent, that uses a word Antogo no longer
 * uses. It reads the app's code for its texts, so a word in a comment or a name in the code is not counted.
 *
 *   npm run words              today's count, by word and by file
 *   npm run words -- --list    every passage
 *   npm run words -- <folder>  another app's src (Cockpit's)
 *
 * The test src/words.test.ts runs it with the suite, and fails on any passage it finds.
 */
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

/**
 * The one place TrainingPeaks' trademark is named: the acknowledgement in Help's lesson on Effective Power, in exactly
 * these words. src/words.test.ts checks that it is there once and nowhere else.
 */
/** Todd, 22 Dec 2026: naming the term in an explanation, with its owner, is right wherever it helps a rider; it is never a label. */
const EXPLAINED = 'Normalized Power \\(a trademark of TrainingPeaks\\)|W′ \\(said “W prime”\\)';
const ACKNOWLEDGED = 'the measurement popularized by TrainingPeaks under its trademarked name, Normalized Power®';
/** Short enough to be a label rather than a sentence. */
const isLabel = (t) => t.replace(/\{…\}/g, '').trim().split(/\s+/).length <= 5 && !/[.!?]$/.test(t.trim());
/** The words, and where each is allowed. `skip` takes away wording that means something else before looking. */
const WORDS = [
  // American spelling throughout (25 Dec 2026): "Pedalling" and "litres" were still on the page.
  { word: 'British spelling', re: /\b(pedall(ing|ed)|(un)?coloured|colours?|favourites?|(kilo|centi|milli)?metres?|(milli)?litres?|centred?|centres|programmes?|(organ|recogn|normal|optim|maxim|minim|summar|priorit|personal|emphas|stabil|real|equal|special|general)is(e|es|ed|ing)|analys(e|ed|ing)|behaviours?|grey|catalogues?|travell(ing|ed)|cancell(ing|ed)|levell(ing|ed)|labell(ing|ed)|modell(ing|ed)|fuell(ing|ed)|licences?|practis(e|es|ed|ing)|judgements?|tyres?|kerbs?|whilst|learnt|fibres?|neighbour(s|ing)?|honour(s|ed)?|ageing|defence|manoeuvres?)\b/i, skip: /--lc-grey\d?/g },
  { word: 'TSS', re: /\bTSS\b/ },
  { word: 'Normalized', re: /\bnormali[sz]ed\b/i, skip: new RegExp(`${ACKNOWLEDGED}|${EXPLAINED}`, 'g') },
  { word: 'NP', re: /\bNP\b/ },
  { word: 'IF', re: /\bIF\b/ },
  { word: 'Intensity Factor', re: /\bintensity factor\b/i },
  // "Almost no (or very little) training stress" in a stretching session's description is ordinary English, not the measure.
  { word: 'Training Stress', re: /\btraining stress\b/i, skip: /\b((almost )?no|very little) training stress\b/gi },
  { word: 'Efficiency factor', re: /\befficiency factor\b/i },
  { word: 'W′', re: /\bW(′|'|’)(?![a-z])/, skip: /W′ \(said “W prime”\)/g },
  { word: 'estimated (in a label)', re: /\bestimated\b/i, when: isLabel },
  // Exercise wording: a stretching strap, a strap or towel around the foot, resistance and lifting straps.
  { word: 'strap', re: /\bstraps?\b/i, skip: /\b(hamstring|calf|quad) stretch with strap\b|\ba strap or towel\b|\b(lifting|yoga|suspension) straps?\b/gi },
];
/** Files whose straps are for stretching and lifting. */
const EXERCISE = /^library\/(mobility|strength)|^engine\/(mobility|strength)/;
/** The banned words in one text a rider can read. Used here, and by Cockpit's check for its watch app's texts, which are not TypeScript. */
const wordsIn = (text, exercise = false) => WORDS.filter((w) => !(w.word === 'strap' && exercise) && (!w.when || w.when(text)) && w.re.test(w.skip ? text.replace(w.skip, ' ') : text)).map((w) => w.word);
const NOT_READ = /node_modules|\.test\.tsx?$|fixtures/;
/** Attributes and properties that hold names for the code, never words on a screen. */
const CODE_NAMES = new Set(['class', 'className', 'id', 'key', 'href', 'for', 'htmlFor', 'style', 'shot', 'data-guide', 'kind', 'type', 'k', 'open']);

function filesIn(root) {
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (NOT_READ.test(p)) continue;
      if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(p)) out.push(p);
    }
  })(root);
  return out.sort();
}

/** One word with no space, written as code writes names: normalizedPower, strap-stopped, breath_strap. */
const codeName = (t) => !/\s/.test(t) && (/^[a-z][\w-]*$/.test(t) || /[./#]/.test(t)) && !/^(strap|straps|estimated|normali[sz]ed)$/.test(t);

function isCode(node, text) {
  const p = node.parent;
  if (!p) return false;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isCaseClause(p) || ts.isExternalModuleReference(p)) return true;
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind)) return true;
  if (ts.isElementAccessExpression(p) || (ts.isPropertyAssignment(p) && p.name === node && !/\s/.test(text))) return true;
  if (ts.isJsxAttribute(p) && CODE_NAMES.has(p.name.getText())) return true;
  if (ts.isJsxExpression(p) && p.parent && ts.isJsxAttribute(p.parent) && CODE_NAMES.has(p.parent.name.getText())) return true;
  if (ts.isPropertyAssignment(p) && CODE_NAMES.has(p.name.getText())) return true;
  return codeName(text);
}

/** Every passage with a banned word: the file, its line, the words found and the text ({…} is a value the app fills in). */
function scan(root) {
  const found = [];
  for (const f of filesIn(root)) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    const src = ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const look = (node, raw) => {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text || isCode(node, text)) return;
      const words = wordsIn(text, EXERCISE.test(rel));
      if (words.length) found.push({ file: rel, line: src.getLineAndCharacterOfPosition(node.getStart()).line + 1, words, text });
    };
    (function visit(n) {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) look(n, n.text);
      else if (ts.isTemplateExpression(n)) look(n, n.head.text + n.templateSpans.map((x) => '{…}' + x.literal.text).join(''));
      else if (ts.isJsxText(n)) look(n, n.text);
      ts.forEachChild(n, visit);
    })(src);
  }
  return found;
}
/** The count: passages, files, and passages for each word (one passage can hold several). */
function count(found) {
  const words = Object.fromEntries(WORDS.map((w) => [w.word, found.filter((x) => x.words.includes(w.word)).length]));
  // "Strap" stands for two things: the breathing sensor, and a heart-rate strap.
  const heart = found.filter((x) => x.words.includes('strap') && /(heart-rate|chest|HR) straps?/i.test(x.text) && !/(?<!heart-rate |chest |HR )\bstraps?\b/i.test(x.text)).length;
  return { passages: found.length, files: new Set(found.map((x) => x.file)).size, words, heartRateStrapOnly: heart };
}
function say(c) {
  return `Word check: ${c.passages} passages in ${c.files} files use a word Antogo no longer uses (one passage can hold several): ${Object.entries(c.words).map(([w, n]) => `${w} ${n}`).join(', ')}. Of the "strap" passages, ${c.heartRateStrapOnly} speak only of a heart-rate strap.`;
}
module.exports = { scan, count, say, wordsIn, ACKNOWLEDGED };

if (require.main === module) {
  const args = process.argv.slice(2), root = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(__dirname, '..', 'src'));
  const found = scan(root);
  if (args.includes('--list')) for (const x of found) console.log(`${x.file}:${x.line}  [${x.words.join(', ')}]  ${x.text.slice(0, 220)}`);
  const by = {};
  for (const x of found) by[x.file] = (by[x.file] ?? 0) + 1;
  if (!args.includes('--list')) for (const [f, n] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(4), f);
  console.log(say(count(found)));
}
