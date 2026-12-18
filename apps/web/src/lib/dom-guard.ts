// Page translation and React (ADR 0024). Chrome's Translate swaps each text node it translates for <font> elements of
// its own. React still holds the original text nodes, so its next insertBefore or removeChild beside one throws
// NotFoundError ("The node before which the new node is to be inserted is not a child of this node"), and the whole
// page fails with "Application error: a client-side exception has occurred". Found on the cluster, 2026-12-17.
//
// The guard lets those two calls tolerate a node that was moved, so the change lands as near as it can and the page
// carries on. A moved text node can still show stale words, which is why streaming answers and live status lines are
// kept out of translation with translate="no" (components/meeting): those stay exact; the guard covers the rest.

type DomOp = "removeChild" | "insertBefore";

/** The three methods the guard needs: Node.prototype in the browser, a stand-in in tests. */
export interface DomMethods {
  removeChild<T extends Node>(child: T): T;
  insertBefore<T extends Node>(node: T, child: Node | null): T;
  appendChild<T extends Node>(node: T): T;
}

/**
 * Make `proto`'s removeChild and insertBefore tolerate a node that something else moved: removing it is skipped, and
 * inserting before it appends instead. `onMismatch` hears each time. Returns a function that undoes the patch.
 */
export function guardDom(proto: DomMethods, onMismatch: (op: DomOp) => void): () => void {
  const { removeChild, insertBefore } = proto;
  proto.removeChild = function <T extends Node>(this: Node & DomMethods, child: T): T {
    if (child.parentNode !== this) {
      onMismatch("removeChild");
      return child;
    }
    return removeChild.call(this, child) as T;
  };
  proto.insertBefore = function <T extends Node>(
    this: Node & DomMethods,
    node: T,
    child: Node | null,
  ): T {
    if (child && child.parentNode !== this) {
      onMismatch("insertBefore");
      return this.appendChild(node);
    }
    return insertBefore.call(this, node, child) as T;
  };
  return () => {
    proto.removeChild = removeChild;
    proto.insertBefore = insertBefore;
  };
}
