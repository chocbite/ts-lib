//The selection and ranges are those of the document of the element, which can be a browser window of the page
type TextControl = HTMLInputElement | HTMLTextAreaElement;

function is_text_control(element: HTMLElement): element is TextControl {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  );
}

/*** Gets the current cursor position (offset) within a contenteditable element, input, or textarea.
 * @param element The editable HTML element.
 * @returns The offset number, or -1 if the element is not focused or no selection exists.*/
export function get_cursor_position(element: HTMLElement): number {
  if (is_text_control(element)) return element.selectionStart ?? -1;

  const selection = element.ownerDocument.getSelection();
  if (
    selection &&
    selection.rangeCount > 0 &&
    element.contains(selection.anchorNode)
  ) {
    const range = selection.getRangeAt(0);
    const pre_caret_range = range.cloneRange();
    pre_caret_range.selectNodeContents(element);
    pre_caret_range.setEnd(range.startContainer, range.startOffset);
    return pre_caret_range.toString().length;
  }
  return -1;
}

/** Sets the cursor position (caret) inside a contenteditable element, input, or textarea.
 * @param element The editable HTML element.
 * @param offset The character offset from the beginning of the element's text content.
 * A negative offset, like the -1 of get_cursor_position when there was no position, leaves the selection as it is.*/
export function set_cursor_position(
  element: HTMLElement,
  offset: number,
): void {
  if (offset < 0) return;
  if (is_text_control(element)) {
    element.focus();
    element.setSelectionRange(offset, offset);
    return;
  }

  const selection = element.ownerDocument.getSelection();
  let chars = 0;
  const set_caret = (node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const node_length = node.textContent?.length ?? 0;
      if (chars + node_length >= offset) {
        const local_offset = offset - chars;
        const range = element.ownerDocument.createRange();
        range.setStart(node, local_offset);
        range.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(range);
        element.focus();
        return true;
      }
      chars += node_length;
    } else {
      for (let i = 0; i < node.childNodes.length; i++)
        if (set_caret(node.childNodes[i])) return true;
    }
    return false;
  };
  //Past the end or without text, the caret goes to the end
  if (!set_caret(element)) set_cursor_end(element);
}

/**Sets the cursor (caret) position at the very end of a contenteditable element, input, or textarea.
 * @param element The editable HTML element.*/
export function set_cursor_end(element: HTMLElement): void {
  if (is_text_control(element)) {
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
    return;
  }

  element.focus();
  const selection = element.ownerDocument.getSelection();
  if (selection) {
    const range = element.ownerDocument.createRange();
    const last_node = element.lastChild;
    if (last_node?.nodeType === Node.TEXT_NODE) {
      range.setStart(last_node, (last_node as Text).length);
      range.setEnd(last_node, (last_node as Text).length);
    } else {
      range.selectNodeContents(element);
      range.collapse(false);
    }
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

/** Selects all content (text and elements) within a contenteditable element, input, or textarea.
 * @param element The editable HTML element.*/
export function set_selection_all(element: HTMLElement): void {
  if (is_text_control(element)) {
    element.focus();
    element.select();
    return;
  }

  element.focus();
  const selection = element.ownerDocument.getSelection();
  if (selection) {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}
