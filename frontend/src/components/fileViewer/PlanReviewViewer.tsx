import { useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Markdown } from '@/lib/markdownConfig'
import { planMarkdownSections } from '@/lib/planParser'
import { useNotesForPlanCard, usePlanNotesStore, type PlanNoteAnchor } from '@/stores/planNotesStore'
import { getUiZoomFactor } from '@/stores/uiScaleStore'
import { PlanNoteCard } from './PlanNoteCard'
import { capturePlanNoteAnchor, restorePlanNoteRange } from './planNoteRanges'

interface SelectionAnchor {
  stepId: string
  quote: string
  anchors: PlanNoteAnchor[]
  left: number
  top: number
  above: boolean
}

interface NoteMark {
  id: string
  left: number
  top: number
  width: number
  first: boolean
}

export function PlanReviewViewer({ content, path }: { content: string; path: string }) {
  const paneRef = useRef<HTMLDivElement>(null)
  const documentRef = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState<SelectionAnchor | null>(null)
  const [draft, setDraft] = useState<SelectionAnchor | null>(null)
  const [text, setText] = useState('')
  const [editingNote, setEditingNote] = useState<string | null>(null)
  const [hoveredNote, setHoveredNote] = useState<string | null>(null)
  const [focusedNote, setFocusedNote] = useState<string | null>(null)
  const activeNote = hoveredNote ?? focusedNote
  const [marks, setMarks] = useState<NoteMark[]>([])
  const sections = useMemo(() => planMarkdownSections(content), [content])
  const notes = useNotesForPlanCard(path)

  useEffect(() => {
    if (draft) return

    const updateSelection = () => {
      const native = window.getSelection()
      const pane = paneRef.current
      const markdown = documentRef.current
      if (!pane || !markdown || !native?.rangeCount || native.isCollapsed) {
        setSelection(null)
        return
      }

      const range = native.getRangeAt(0)
      const sectionOf = (node: Node) =>
        (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-plan-step]')
      const start = sectionOf(range.startContainer)
      const end = sectionOf(range.endContainer)
      if (!start || !end || !markdown.contains(start) || !markdown.contains(end)) {
        setSelection(null)
        return
      }

      const bounds = pane.getBoundingClientRect()
      const scrollBounds = markdown.getBoundingClientRect()
      const lines = range.getClientRects()
      const zoom = getUiZoomFactor()
      const line = Array.from(lines).reverse().find((rect) =>
        rect.bottom > scrollBounds.top && rect.top < scrollBounds.bottom,
      )
      if (!line) {
        setSelection(null)
        return
      }

      const above = line.bottom + 44 * zoom > bounds.bottom
      const left = Math.min(
        Math.max(8, (line.left - bounds.left) / zoom),
        Math.max(8, bounds.width / zoom - 112),
      )
      const top = ((above ? line.top : line.bottom) - bounds.top) / zoom + (above ? -6 : 6)
      const anchors = Array.from(markdown.querySelectorAll<HTMLElement>('[data-plan-step]')).flatMap((section, index) => {
        const anchor = capturePlanNoteAnchor(range, section, index, sections[index]!.markdown)
        return anchor ? [anchor] : []
      })
      const quote = (start === end ? native.toString() : anchors.map((anchor) => anchor.text).join('\n')).trim()
      setSelection(quote ? { stepId: start.dataset.planStep ?? '', quote, anchors, left, top, above } : null)
    }

    document.addEventListener('selectionchange', updateSelection)
    window.addEventListener('resize', updateSelection)
    return () => {
      document.removeEventListener('selectionchange', updateSelection)
      window.removeEventListener('resize', updateSelection)
    }
  }, [draft, sections])

  useEffect(() => {
    const pane = paneRef.current
    const viewer = documentRef.current
    if (!pane || !viewer) return
    const elements = Array.from(viewer.querySelectorAll<HTMLElement>('[data-plan-step]'))

    const measure = () => {
      const bounds = pane.getBoundingClientRect()
      const visible = viewer.getBoundingClientRect()
      const zoom = getUiZoomFactor()
      setMarks(notes.flatMap((note) => {
        const ranges = (note.anchors ?? []).map((anchor) => {
          const element = elements[anchor.section]
          return element && sections[anchor.section]?.markdown === anchor.markdown
            ? restorePlanNoteRange(anchor, element)
            : null
        })
        if (!ranges.every((range) => range !== null)) return []
        return ranges.flatMap((range) => Array.from(range.getClientRects())).flatMap((rect) => {
          const left = Math.max(rect.left, visible.left)
          const right = Math.min(rect.right, visible.right)
          if (right <= left || rect.bottom <= visible.top || rect.bottom > visible.bottom) return []
          return [{
            id: note.id,
            left: (left - bounds.left) / zoom,
            top: (rect.bottom - bounds.top) / zoom - 4,
            width: (right - left) / zoom,
          }]
        }).map((mark, index) => ({ ...mark, first: index === 0 }))
      }))
    }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(viewer)
    if (viewer.firstElementChild) observer?.observe(viewer.firstElementChild)
    viewer.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      viewer.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [notes, sections])

  const closeDraft = () => {
    setDraft(null)
    setText('')
    setSelection(null)
  }

  const save = () => {
    if (!draft || !text.trim()) return
    const store = usePlanNotesStore.getState()
    store.setPlanPath(path)
    store.addNote({ stepId: draft.stepId, field: 'whole_step', quote: draft.quote, anchors: draft.anchors, text: text.trim() })
    closeDraft()
  }

  const renderNote = (note: (typeof notes)[number]) => (
    <div
      key={note.id}
      className="mt-3"
      onFocus={() => setFocusedNote(note.id)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedNote(null)
      }}
    >
      <PlanNoteCard
        note={note}
        path={path}
        showStep={!sections.some((section) => section.stepId === note.stepId)}
        editing={note.id === editingNote}
        editLocked={notes.some((candidate) => candidate.id === editingNote)}
        onEdit={(editing) => setEditingNote(editing ? note.id : null)}
        active={note.id === activeNote}
      />
    </div>
  )

  return (
    <div ref={paneRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        ref={documentRef}
        className="min-h-0 flex-1 overflow-auto custom-scrollbar"
        onScroll={() => setSelection(null)}
      >
        <div className="mx-auto max-w-3xl px-5 py-6 sm:px-8">
          {sections.map(({ stepId, markdown }, index) => (
            <section key={index} className="mb-8 last:mb-0">
              <div data-plan-step={stepId}>
                <Markdown content={markdown} baseFilePath={path} className="prose-base select-text wrap-anywhere" />
              </div>
              {notes.filter((note) => note.stepId === stepId).map(renderNote)}
            </section>
          ))}
          {notes.filter((note) => !sections.some((section) => section.stepId === note.stepId)).map(renderNote)}
        </div>
      </div>
      {!draft && marks.map((mark, index) => (
        <button
          key={`${mark.id}-${index}`}
          type="button"
          title="Go to comment"
          aria-label="Go to comment"
          data-plan-note-mark={mark.id}
          tabIndex={mark.first ? 0 : -1}
          className={`absolute z-[1] h-2 border-b-2 focus-visible:outline focus-visible:outline-primary ${activeNote === mark.id ? 'border-primary bg-primary/20' : 'border-primary/50'}`}
          style={{ left: mark.left, top: mark.top, width: mark.width }}
          onPointerEnter={() => setHoveredNote(mark.id)}
          onPointerLeave={() => setHoveredNote(null)}
          onFocus={() => setFocusedNote(mark.id)}
          onBlur={() => setFocusedNote(null)}
          onClick={() => {
            const card = Array.from(documentRef.current?.querySelectorAll<HTMLElement>('[data-plan-note]') ?? [])
              .find((element) => element.dataset.planNote === mark.id)
            card?.scrollIntoView({ block: 'nearest' })
            card?.focus({ preventScroll: true })
          }}
        />
      ))}
      {selection && !draft && (
        <Button
          size="sm"
          variant="outline"
          title="Comment on the selected text"
          className="absolute z-10 shadow-md"
          style={{
            left: selection.left,
            top: selection.top,
            transform: selection.above ? 'translateY(-100%)' : undefined,
          }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setDraft(selection)
            window.getSelection()?.removeAllRanges()
          }}
        >
          <MessageSquare aria-hidden="true" />
          Comment
        </Button>
      )}
      {draft && (
        <form
          aria-label="New comment"
          className="absolute inset-x-3 bottom-3 z-10 mx-auto max-w-lg space-y-2 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg"
          onSubmit={(event) => { event.preventDefault(); save() }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              closeDraft()
            }
          }}
        >
          <blockquote className="line-clamp-2 border-l-2 border-primary/50 pl-2 text-sm text-muted-foreground wrap-anywhere" title={draft.quote}>
            {draft.quote}
          </blockquote>
          <textarea
            aria-label="Comment text"
            placeholder="Write a comment…"
            autoFocus
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="w-full resize-y rounded-md border border-border bg-background p-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" title="Discard this comment" onClick={closeDraft}>Cancel</Button>
            <Button type="submit" size="sm" title="Save this comment" disabled={!text.trim()}>Save comment</Button>
          </div>
        </form>
      )}
    </div>
  )
}
