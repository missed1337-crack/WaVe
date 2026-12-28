/**
 * Finds the URL helper inside YouTube's TV player script and makes the script hand it out.
 * The method follows yt-dlp's ejs (github.com/yt-dlp/ejs, released into the public domain).
 * The TV stream takes only the values of the TV player itself: the web player's give 403.
 */
import { parse } from "meriyah";

interface Node {
  type: string;
  range?: [number, number];
  // The tree is walked by shape: every other field is looked at only after its type is checked.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

interface Named {
  name: Node;
  body: Node[];
}

/** Places of "set", "alr" and "yes" in the script's word list, as the keyed calls refer to them. */
interface Words {
  set: number;
  setAlr: number;
  alrYes: number;
}

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && typeof (value as Node).type === "string";

/** The first answer of `look`, going through the tree in order. */
function search<T>(node: Node, look: (node: Node) => T | null): T | null {
  const own = look(node);
  if (own !== null) return own;
  for (const child of Object.values(node)) {
    for (const item of Array.isArray(child) ? child : [child]) {
      if (!isNode(item)) continue;
      const found = search(item, look);
      if (found !== null) return found;
    }
  }
  return null;
}

const isLiteral = (node: Node | undefined, kind: "string" | "number"): boolean => node?.type === "Literal" && typeof node.value === kind;

/** The statements inside the function that wraps the whole script. */
function wrapped(program: Node): Node[] {
  const last: Node | undefined = program.body.at(-1);
  const callee: Node | undefined = last?.type === "ExpressionStatement" && last.expression.type === "CallExpression" ? last.expression.callee : undefined;
  const wrapper = callee?.type === "MemberExpression" ? callee.object : callee;
  if (wrapper?.type !== "FunctionExpression" || !wrapper.body) throw new Error("player script has an unexpected layout");
  return wrapper.body.body;
}

function initialisers(statement: Node): Node[] {
  if (statement.type === "VariableDeclaration") return statement.declarations.map((declared: Node) => declared.init).filter(isNode);
  if (statement.type === "ExpressionStatement" && statement.expression.type === "AssignmentExpression") return [statement.expression.right];
  return [];
}

function readWords(statements: Node[]): Words | null {
  for (const value of statements.slice(0, 30).flatMap(initialisers)) {
    let words: string[] | null = null;
    if (value.type === "ArrayExpression" && value.elements.length > 500)
      words = value.elements.map((item: Node | null) => (item && isLiteral(item, "string") ? item.value : ""));
    else if (
      value.type === "CallExpression" &&
      value.callee.type === "MemberExpression" &&
      value.callee.property.name === "split" &&
      isLiteral(value.callee.object, "string") &&
      isLiteral(value.arguments[0], "string")
    )
      words = value.callee.object.value.split(value.arguments[0].value);
    if (!words) continue;
    const [set, alr, yes] = ["set", "alr", "yes"].map((word) => words.indexOf(word));
    if (set >= 0 && alr >= 0 && yes >= 0) return { set, setAlr: set ^ alr, alrYes: alr ^ yes };
  }
  return null;
}

function namedFunctions(statement: Node): Named[] {
  if (statement.type === "FunctionDeclaration") return statement.id && statement.body ? [{ name: statement.id, body: statement.body.body }] : [];
  const pairs: Array<[Node, Node | null]> =
    statement.type === "VariableDeclaration"
      ? statement.declarations.map((declared: Node) => [declared.id, declared.init])
      : statement.type === "ExpressionStatement" && statement.expression.type === "AssignmentExpression" && statement.expression.operator === "="
        ? [[statement.expression.left, statement.expression.right]]
        : [];
  return pairs
    .filter(([name, value]) => (name.type === "Identifier" || name.type === "MemberExpression") && value?.type === "FunctionExpression" && !value.async)
    .map(([name, value]) => ({ name, body: value!.body.body }));
}

const setsAlrYes = (statement: Node): boolean =>
  statement.type === "ExpressionStatement" &&
  statement.expression.type === "CallExpression" &&
  statement.expression.callee.type === "MemberExpression" &&
  statement.expression.arguments.length === 2 &&
  statement.expression.arguments[0].value === "alr" &&
  statement.expression.arguments[1].value === "yes";

const isTrue = (node: Node | undefined): boolean =>
  (node?.type === "Literal" && node.value === true) || (node?.type === "UnaryExpression" && node.operator === "!" && node.argument.value === 0);

/** `words[12]` or `words[key ^ 12]`: the number, and whether a key is mixed in. */
function placeOf(node: Node | undefined): { at: number; keyed: boolean } | null {
  if (!node) return null;
  if (isLiteral(node, "number")) return { at: node.value, keyed: false };
  if (node.type === "MemberExpression" && node.computed) return placeOf(node.property);
  if (node.type === "BinaryExpression" && node.operator === "^") {
    const side = [node.right, node.left].find((part: Node) => isLiteral(part, "number"));
    if (side) return { at: side.value, keyed: true };
  }
  return null;
}

/** The key under which this function does `url.set("alr", "yes")`; "plain" when it needs none. */
function keyOf(body: Node[], words: Words): number | "plain" | null {
  const block: Node = { type: "BlockStatement", body };
  const buildsUrl = search(block, (node) => (node.type === "NewExpression" && isTrue(node.arguments[1]) ? true : null));
  if (!buildsUrl) return null;
  return search<number | "plain">(block, (node) => {
    if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression" || node.arguments.length < 2) return null;
    const places = [placeOf(node.callee.property), placeOf(node.arguments[0]), placeOf(node.arguments[1])];
    const [method, first, second] = places;
    if (!method || !first || !second || (method.at ^ first.at) !== words.setAlr || (first.at ^ second.at) !== words.alrYes) return null;
    return places.some((place) => place!.keyed) ? method.at ^ words.set : "plain";
  });
}

function calledName(callee: Node | undefined): string | null {
  if (callee?.type === "Identifier") return callee.name;
  if (callee?.type === "MemberExpression" && callee.property.type === "Identifier") return callee.property.name;
  return callee?.type === "SequenceExpression" ? calledName(callee.expressions.at(-1)) : null;
}

/** The leading numbers of a real call of `name` that lead to `key`. */
function keyArguments(statements: Node[], name: string, key: number): number[] | null {
  for (const statement of statements) {
    const found = search(statement, (node) => {
      if (node.type !== "CallExpression" || calledName(node.callee) !== name || !isLiteral(node.arguments[0], "number")) return null;
      const a: number = node.arguments[0].value;
      if (isLiteral(node.arguments[1], "number")) {
        const b: number = node.arguments[1].value;
        if ((a ^ b) === key || a + b === key || a - b === key) return [a, b];
      }
      return a === key ? [a] : null;
    });
    if (found) return found;
  }
  return null;
}

/** When the key comes from a stored value instead of the arguments: the line that sets that value. */
function keySetter(statement: Node, key: number, text: (node: Node) => string): string | null {
  const init = initialisers(statement)[0];
  if (!init) return null;
  if (init.type === "MemberExpression") return `${text(init)} = ${key}`;
  if (init.type !== "BinaryExpression") return null;
  const slotFirst = init.left.type === "MemberExpression";
  const [slot, number]: Node[] = slotFirst ? [init.left, init.right] : [init.right, init.left];
  if (slot.type !== "MemberExpression" || !isLiteral(number, "number")) return null;
  const value: number = number.value;
  const wanted: Record<string, number> = {
    "%": value > key ? key : key + value,
    "^": key ^ value,
    "+": key - value,
    "-": slotFirst ? key + value : value - key,
    "&": key,
    "|": key,
  };
  return init.operator in wanted ? `${text(slot)} = ${wanted[init.operator]}` : null;
}

/** Calls of small helpers that fill in prototypes: the script does not load without them. */
function prototypeHelpers(statements: Node[], text: (node: Node) => string): Set<string> {
  const helpers = statements.filter(
    (statement) =>
      statement.type === "ExpressionStatement" &&
      statement.expression.type === "AssignmentExpression" &&
      statement.expression.right.type === "FunctionExpression" &&
      statement.expression.right.body.body.some(
        (line: Node) =>
          line.type === "ExpressionStatement" &&
          line.expression.type === "AssignmentExpression" &&
          line.expression.left.type === "MemberExpression" &&
          line.expression.left.property.name === "prototype",
      ),
  );
  return new Set(helpers.map((statement) => text(statement.expression.left)));
}

/** What a page has and a worker thread lacks. */
export const PAGE_SETUP = `
for (const [name, value] of Object.entries({ XMLHttpRequest: { prototype: {} }, document: Object.create(null), navigator: Object.create(null), self: globalThis, window: globalThis }))
  if (typeof globalThis[name] === "undefined") globalThis[name] = value;
Object.defineProperty(globalThis, "location", { value: new URL("https://www.youtube.com/watch?v=nuvo"), configurable: true, writable: true });`;

const solver = (call: string, setter: string, args: number[]) => `({ n, sig }) => {
  ${setter};
  const url = (${call})(${args.map((arg) => `${arg}, `).join("")}"https://youtube.com/watch?v=nuvo", "s", sig ? encodeURIComponent(sig) : undefined);
  url.set("n", n);
  const proto = Object.getPrototypeOf(url);
  const method = Object.keys(proto).concat(Object.getOwnPropertyNames(proto)).find((key) => !["constructor", "set", "get", "clone"].includes(key));
  if (method) url[method]();
  const s = url.get("s");
  return { n: url.get("n") ?? null, sig: s ? decodeURIComponent(s) : null };
}`;

/** The player script without its start-up calls; running it leaves the found helpers in `globalThis.nuvoSolvers`. */
export function openPlayer(script: string): string {
  const program = parse(script, { ranges: true }) as unknown as Node;
  const text = (node: Node) => script.slice(node.range![0], node.range![1]);
  const statements = wrapped(program);
  const words = readWords(statements);
  const solvers: string[] = [];
  for (const { name, body } of statements.flatMap(namedFunctions)) {
    if (body.some(setsAlrYes)) {
      solvers.push(solver(text(name), "", []));
      continue;
    }
    const key = words && keyOf(body, words);
    if (key === null) continue;
    if (key === "plain") {
      solvers.push(solver(text(name), "", []));
      continue;
    }
    const called = calledName(name);
    const args = called === null ? null : keyArguments(statements, called, key);
    if (args) {
      solvers.push(solver(text(name), "", args));
      continue;
    }
    const setter = body
      .slice(0, 5)
      .map((statement) => keySetter(statement, key, text))
      .find((line) => line !== null);
    if (setter) solvers.push(solver(text(name), setter, []));
  }
  if (solvers.length === 0) throw new Error("player script has no known URL helper");

  const helpers = prototypeHelpers(statements, text);
  const runs = ({ type, expression }: Node) =>
    type !== "ExpressionStatement" ||
    expression.type === "AssignmentExpression" ||
    expression.type === "Literal" ||
    (expression.type === "CallExpression" && helpers.has(text(expression.callee)));
  let out = "";
  let from = 0;
  for (const statement of statements) {
    if (runs(statement)) continue;
    out += `${script.slice(from, statement.range![0])};`;
    from = statement.range![1];
  }
  const end = Math.max(from, statements.at(-1)!.range![1]);
  return `${out}${script.slice(from, end)};globalThis.nuvoSolvers = [${solvers.join(",\n")}];${script.slice(end)}`;
}
