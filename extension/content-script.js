(() => {
  const MAX_LENGTH = 500000;
  const sel = window.getSelection();
  let text;
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    text = document.body.innerText;
  } else {
    const selRange = sel.getRangeAt(0);
    const range = document.createRange();
    range.setStart(selRange.startContainer, selRange.startOffset);
    range.setEnd(document.body, document.body.childNodes.length);
    text = range.toString();
  }
  return text.slice(0, MAX_LENGTH);
})();
