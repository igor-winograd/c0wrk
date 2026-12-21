import type { PlanNoteAnchor } from '@/stores/planNotesStore'

export function capturePlanNoteAnchor(
  selection: Range, section: HTMLElement, index: number, markdown: string,
): PlanNoteAnchor | null {
  if (!selection.intersectsNode(section)) return null
  const local = document.createRange()
  local.selectNodeContents(section)
  if (section.contains(selection.startContainer)) local.setStart(selection.startContainer, selection.startOffset)
  if (section.contains(selection.endContainer)) local.setEnd(selection.endContainer, selection.endOffset)
  const text = local.toString()
  if (!text.trim()) return null
  const prefix = document.createRange()
  prefix.selectNodeContents(section)
  prefix.setEnd(local.startContainer, local.startOffset)
  const start = prefix.toString().length
  return { section: index, markdown, start, end: start + text.length, text }
}

export function restorePlanNoteRange(anchor: PlanNoteAnchor, section: HTMLElement): Range | null {
  if (section.textContent?.slice(anchor.start, anchor.end) !== anchor.text) return null
  const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = 0
  let started = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const next = offset + (node.textContent?.length ?? 0)
    if (!started && anchor.start < next) {
      range.setStart(node, anchor.start - offset)
      started = true
    }
    if (started && anchor.end <= next) {
      range.setEnd(node, anchor.end - offset)
      return range
    }
    offset = next
  }
  return null
}
