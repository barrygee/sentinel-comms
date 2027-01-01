/**
 * Select all of an element's text and put it on the clipboard. Resolves to whether it was copied;
 * when it wasn't, the text is left selected for the user to copy.
 */
export async function copyElementText(element: HTMLElement): Promise<boolean> {
  getSelection()?.selectAllChildren(element)
  try {
    // Browsers leave the clipboard out of pages served over plain http, which is how Sentinel is
    // opened from another device. The older command still works there, on what is selected.
    if (!('clipboard' in navigator)) return document.execCommand('copy')
    await navigator.clipboard.writeText(element.textContent)
    return true
  } catch {
    return false
  }
}
