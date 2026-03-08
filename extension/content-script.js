(() => {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    return document.body.innerText;
  }
  const selRange = sel.getRangeAt(0);
  const range = document.createRange();
  range.setStart(selRange.startContainer, selRange.startOffset);
  range.setEnd(document.body, document.body.childNodes.length);
  return range.toString();
})();
