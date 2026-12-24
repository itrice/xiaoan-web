import { apiBase, apiBinary } from "./api";
import { normalizeProtectedResourcePath } from "./protected-resource";

export function protectedImage(
  node: HTMLImageElement,
  initialSource: string | null | undefined
) {
  let source = "";
  let requestSequence = 0;
  let controller: AbortController | null = null;
  let objectUrl = "";
  let destroyed = false;

  function releaseObjectUrl() {
    if (!objectUrl) return;
    URL.revokeObjectURL(objectUrl);
    objectUrl = "";
  }

  function resetNode() {
    node.removeAttribute("src");
    node.removeAttribute("aria-busy");
    delete node.dataset.loadState;
  }

  async function load(nextSource: string | null | undefined) {
    const normalizedSource = String(nextSource || "").trim();
    if (
      normalizedSource === source &&
      (normalizedSource === "" ||
        ["loading", "ready"].includes(node.dataset.loadState || ""))
    ) {
      return;
    }

    const sequence = ++requestSequence;
    source = normalizedSource;
    controller?.abort();
    controller = null;
    releaseObjectUrl();
    resetNode();

    if (!source) {
      node.dataset.loadState = "empty";
      return;
    }

    if (/^(blob:|data:)/i.test(source)) {
      node.src = source;
      node.dataset.loadState = "ready";
      return;
    }

    const nextController = new AbortController();
    controller = nextController;
    node.setAttribute("aria-busy", "true");
    node.dataset.loadState = "loading";

    try {
      const response = await apiBinary(
        normalizeProtectedResourcePath(source, apiBase),
        { signal: nextController.signal }
      );
      const blob = await response.blob();
      if (sequence !== requestSequence || destroyed) return;
      if (!blob.type.toLowerCase().startsWith("image/")) {
        throw new Error("附件响应不是图片");
      }
      objectUrl = URL.createObjectURL(blob);
      node.src = objectUrl;
      node.dataset.loadState = "ready";
    } catch (error) {
      if (
        sequence !== requestSequence ||
        destroyed ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      node.dataset.loadState = "error";
    } finally {
      if (sequence === requestSequence && !destroyed) {
        node.removeAttribute("aria-busy");
      }
    }
  }

  void load(initialSource);

  return {
    update(nextSource: string | null | undefined) {
      void load(nextSource);
    },
    destroy() {
      destroyed = true;
      requestSequence += 1;
      controller?.abort();
      controller = null;
      releaseObjectUrl();
    }
  };
}
