// @vitest-environment node
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { PAGE_SETUP, openPlayer } from "./tvPlayer";

const WORDS = `var w="${["get", "set", "other", "alr", "yes", "n"].join("{")}".split("{");`;
// The shape of YouTube's URL object: `set`, `get`, `clone` and one method that rewrites n.
const URL_CLASS = `
  var U=function(url,strict){this.p={}};
  U.prototype.set=function(k,v){this.p[k]=v};
  U.prototype.get=function(k){return this.p[k]};
  U.prototype.clone=function(){return this};
  U.prototype.zz=function(){if(this.p.n)this.p.n=this.p.n.split("").reverse().join("")};`;

const wrap = (body: string) => `(function(){'use strict';${WORDS}${URL_CLASS}${body}}).call(this);`;

function run(script: string) {
  const context = vm.createContext({ URL });
  vm.runInContext(PAGE_SETUP, context);
  vm.runInContext(openPlayer(script), context);
  return (input: { n?: string; sig?: string }) =>
    JSON.parse(vm.runInContext(`JSON.stringify(nuvoSolvers.map((solve) => solve(${JSON.stringify(input)})))`, context) as string) as Array<{
      n: string | null;
      sig: string | null;
    }>;
}

describe("the TV player's URL helper", () => {
  it("is found by its plain call", () => {
    const solve = run(wrap(`var h=function(url,s,v){url=new U(url,!0);url.set("alr","yes");if(v)url.set(s,decodeURIComponent(v).slice(1));return url};`));
    expect(solve({ n: "abc" })).toEqual([{ n: "cba", sig: null }]);
    expect(solve({ sig: "x=yz" })).toEqual([{ n: null, sig: "=yz" }]);
  });

  it("is found through the word list", () => {
    const solve = run(wrap(`var h=function(url,s,v){url=new U(url,!0);url[w[1]](w[3],w[4]);return url};`));
    expect(solve({ n: "abc" })).toEqual([{ n: "cba", sig: null }]);
  });

  it("is called with the key its own callers use", () => {
    // key = 20 ^ 3 = 23: w[key ^ 22] is "set", w[key ^ 20] "alr", w[key ^ 19] "yes"
    const solve = run(
      wrap(`var h=function(a,b,url,s,v){var k=a^b;url=new U(url,!0);url[w[k^22]](w[k^20],w[k^19]);return url};
        var user=function(){return h(20,3,"https://example.test")};`),
    );
    expect(solve({ n: "abc" })).toEqual([{ n: "cba", sig: null }]);
  });

  it("leaves the script's own start-up calls out", () => {
    const script = wrap(`var h=function(url){url=new U(url,!0);url.set("alr","yes");return url};start();document.body.append(1);`);
    expect(run(script)({ n: "ab" })).toEqual([{ n: "ba", sig: null }]);
  });

  it("says so when the script is not a player", () => {
    expect(() => openPlayer("var a = 1;")).toThrow("unexpected layout");
    expect(() => openPlayer(wrap("var a=1;"))).toThrow("no known URL helper");
  });
});
