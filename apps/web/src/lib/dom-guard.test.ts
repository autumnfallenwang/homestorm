import { afterEach, describe, expect, it } from "vitest";
import { errorReport } from "./client-errors";
import { type DomMethods, guardDom } from "./dom-guard";

/** Just enough of a DOM node: children in order, and the browser's NotFoundError for a node that isn't a child. */
class FakeNode {
  parentNode: FakeNode | null = null;
  children: FakeNode[] = [];
  constructor(readonly name: string) {}

  appendChild(node: FakeNode): FakeNode {
    node.parentNode?.children.splice(node.parentNode.children.indexOf(node), 1);
    this.children.push(node);
    node.parentNode = this;
    return node;
  }
  insertBefore(node: FakeNode, child: FakeNode | null): FakeNode {
    if (!child) return this.appendChild(node);
    const at = this.children.indexOf(child);
    if (at < 0)
      throw new Error(
        "NotFoundError: The node before which the new node is to be inserted is not a child of this node.",
      );
    node.parentNode?.children.splice(node.parentNode.children.indexOf(node), 1);
    this.children.splice(this.children.indexOf(child), 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(child: FakeNode): FakeNode {
    const at = this.children.indexOf(child);
    if (at < 0)
      throw new Error("NotFoundError: The node to be removed is not a child of this node.");
    this.children.splice(at, 1);
    child.parentNode = null;
    return child;
  }
  replaceChild(node: FakeNode, child: FakeNode): void {
    this.children[this.children.indexOf(child)] = node;
    node.parentNode = this;
    child.parentNode = null;
  }
}

const names = (n: FakeNode) => n.children.map((c) => c.name);
const proto = FakeNode.prototype as unknown as DomMethods;
let undo: (() => void) | null = null;

afterEach(() => {
  undo?.();
  undo = null;
});

/** "Send" beside an icon, with the word swapped for translation's <font>, as Chrome's Translate does. */
function translatedButton() {
  const button = new FakeNode("button");
  const icon = button.appendChild(new FakeNode("icon"));
  const word = button.appendChild(new FakeNode("Send"));
  button.replaceChild(new FakeNode("<font>Send</font>"), word);
  return { button, icon, word };
}

describe("guardDom", () => {
  it("is needed: without it, React's insert beside a translated word throws", () => {
    const { button, word } = translatedButton();
    expect(() => button.insertBefore(new FakeNode("spinner"), word)).toThrow(/NotFoundError/);
  });

  it("appends instead of throwing when the node to insert before was moved", () => {
    const heard: string[] = [];
    undo = guardDom(proto, (op) => heard.push(op));
    const { button, icon, word } = translatedButton();
    button.removeChild(icon);
    button.insertBefore(new FakeNode("spinner"), word);
    expect(names(button)).toEqual(["<font>Send</font>", "spinner"]);
    expect(heard).toEqual(["insertBefore"]);
  });

  it("skips removing a node that was moved, and leaves the rest alone", () => {
    const heard: string[] = [];
    undo = guardDom(proto, (op) => heard.push(op));
    const { button, word } = translatedButton();
    expect(button.removeChild(word)).toBe(word);
    expect(names(button)).toEqual(["icon", "<font>Send</font>"]);
    expect(heard).toEqual(["removeChild"]);
  });

  it("changes nothing when the nodes are where React left them", () => {
    const heard: string[] = [];
    undo = guardDom(proto, (op) => heard.push(op));
    const list = new FakeNode("ul");
    const a = list.appendChild(new FakeNode("a"));
    list.insertBefore(new FakeNode("b"), a);
    list.insertBefore(new FakeNode("c"), null);
    list.removeChild(a);
    expect(names(list)).toEqual(["b", "c"]);
    expect(heard).toEqual([]);
  });

  it("can be undone", () => {
    undo = guardDom(proto, () => {});
    undo();
    undo = null;
    const { button, word } = translatedButton();
    expect(() => button.removeChild(word)).toThrow(/NotFoundError/);
  });
});

describe("errorReport", () => {
  it("keeps the error, the path and whether the page was translated, cut to the API's limits", () => {
    const report = errorReport(
      "render",
      { message: "x".repeat(1_200), stack: "y".repeat(5_000) },
      { pathname: "/m/abc", translated: true },
    );
    expect(report).toEqual({
      kind: "render",
      message: "x".repeat(1_000),
      stack: "y".repeat(4_000),
      url: "/m/abc",
      translated: true,
    });
    expect(
      errorReport("dom_guard", { message: "" }, { pathname: "/", translated: false }).message,
    ).toBe("(no message)");
  });
});
