import { useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquare, Pencil, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Markdown } from '@/lib/markdownConfig'
import { planMarkdownSections } from '@/lib/planParser'
import { useNotesForPlanCard, usePlanNotesStore } from '@/stores/planNotesStore'
import { getUiZoomFactor } from '@/stores/uiScaleStore'
import { PlanEditor } from './PlanEditor'

interface SelectionAnchor {
  stepId: string
  quote: string
  left: number
  top: number
  above: boolean
}

export function PlanReviewViewer({ content, path }: { content: string; path: string }) {
  const paneRef = useRef<HTMLDivElement>(null)
  const documentRef = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const [selection, setSelection] = useState<SelectionAnchor | null>(null)
  const [draft, setDraft] = useState<SelectionAnchor | null>(null)
  const [text, setText] = useState('')
  const sections = useMemo(() => planMarkdownSections(content), [content])
  const notes = useNotesForPlanCard(path)

  useEffect(() => {
    if (editing || draft) return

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
      const quote = native.toString().trim()
      if (!quote || !start || !end || !markdown.contains(start) || !markdown.contains(end)) {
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
      setSelection({ stepId: start.dataset.planStep ?? '', quote, left, top, above })
    }

    document.addEventListener('selectionchange', updateSelection)
    window.addEventListener('resize', updateSelection)
    return () => {
      document.removeEventListener('selectionchange', updateSelection)
      window.removeEventListener('resize', updateSelection)
    }
  }, [editing, draft])

  const closeDraft = () => {
    setDraft(null)
    setText('')
    setSelection(null)
  }

  const save = () => {
    if (!draft || !text.trim()) return
    const store = usePlanNotesStore.getState()
    store.setPlanPath(path)
    store.addNote({ stepId: draft.stepId, field: 'whole_step', quote: draft.quote, text: text.trim() })
    closeDraft()
  }

  return (
    <div ref={paneRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {sections.some(({ stepId }) => stepId) && (
        <div className="flex shrink-0 justify-end border-b border-border px-3 py-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSelection(null)
              setEditing(!editing)
            }}
            title={editing ? 'Return to the rendered plan' : 'Edit the plan file'}
            disabled={draft !== null}
          >
            {!editing && <Pencil aria-hidden="true" />}
            {editing ? 'Back to plan' : 'Edit plan'}
          </Button>
        </div>
      )}
      {editing ? <PlanEditor content={content} path={path} /> : (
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
                {notes.filter((note) => note.stepId === stepId).map((note) => (
                  <div key={note.id} className="mt-3 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
                    {note.quote && (
                      <p className="line-clamp-2 border-l-2 border-primary/50 pl-2 text-xs text-muted-foreground wrap-anywhere" title={note.quote}>
                        {note.quote}
                      </p>
                    )}
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere">{note.text}</p>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        aria-label="Delete comment"
                        title="Delete comment"
                        onClick={() => usePlanNotesStore.getState().removeNote(note.id)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
        </div>
      )}
      {selection && !draft && !editing && (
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
