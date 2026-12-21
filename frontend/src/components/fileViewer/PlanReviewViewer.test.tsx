// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { writeFile } from '@/api/files'
import { assemblePlanFeedback } from '@/lib/planFeedback'
import { usePlanNotesStore } from '@/stores/planNotesStore'
import { PlanReviewViewer } from './PlanReviewViewer'

vi.mock('@/api/files', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/api/files')>(),
  writeFile: vi.fn(() => Promise.resolve()),
}))

const plan = '# Step 1 (build): Build the feature\n\n**What**: Add a button.\n\n- Check the result.\n'
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  usePlanNotesStore.getState().setPlanPath(null)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 600, 500))
  vi.spyOn(Range.prototype, 'getClientRects')
    .mockReturnValue([new DOMRect(40, 80, 100, 20)] as unknown as DOMRectList)
})

afterEach(() => {
  act(() => root.unmount())
  window.getSelection()?.removeAllRanges()
  host.remove()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function open(content = plan, path = 'plan.md') {
  act(() => root.render(<PlanReviewViewer key={path} content={content} path={path} />))
}

function select(node: Node) {
  act(() => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
}

function button(label: string) {
  return Array.from(host.querySelectorAll('button')).find((node) => node.textContent?.trim() === label)
}

function click(label: string) {
  act(() => button(label)!.click())
}

function type(text: string) {
  const box = host.querySelector('textarea')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text)
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('renders Markdown and saves a comment with the selected quote without editing the file', () => {
  open()
  expect(host.querySelector('h1')?.textContent).toContain('Build the feature')
  expect(host.querySelector('strong')?.textContent).toBe('What')
  expect(button('Comment')).toBeUndefined()

  select(host.querySelector('li')!)
  click('Comment')
  expect(host.querySelector('blockquote')?.textContent).toBe('Check the result.')
  expect(button('Save comment')?.disabled).toBe(true)
  type('Cover keyboard use')
  click('Save comment')

  const notes = usePlanNotesStore.getState().notes
  expect(notes).toMatchObject([{ stepId: 'build', quote: 'Check the result.', text: 'Cover keyboard use' }])
  expect(assemblePlanFeedback(plan, notes, '')).toContain('build / whole_step — quote: «Check the result.»')
  expect(host.textContent).toContain('Cover keyboard use')
  expect(writeFile).not.toHaveBeenCalled()

  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Delete comment"]')!.click())
  expect(usePlanNotesStore.getState().notes).toEqual([])
})

it('ignores outside selections and cancels a draft without saving a comment', () => {
  open()
  const outside = document.createElement('p')
  outside.textContent = 'Outside the plan'
  document.body.append(outside)
  try {
    select(outside)
    expect(button('Comment')).toBeUndefined()
    select(host.querySelector('h1')!)
    click('Comment')
    type('Discard me')
    click('Cancel')
    expect(host.querySelector('textarea')).toBeNull()
    expect(usePlanNotesStore.getState().notes).toEqual([])
  } finally {
    outside.remove()
  }
})

it('lets the reviewer comment on an unstructured plan and keeps comments when returning to it', () => {
  open('# Overview\n\nA plan without steps.')
  select(host.querySelector('p')!)
  click('Comment')
  type('Add milestones')
  click('Save comment')
  expect(assemblePlanFeedback('', usePlanNotesStore.getState().notes, '')).toContain(
    'Plan — quote: «A plan without steps.»',
  )
  open(plan, 'other.md')
  expect(host.textContent).not.toContain('Add milestones')
  open('# Overview\n\nA plan without steps.')
  expect(host.textContent).toContain('Add milestones')
})

it('marks the selected occurrence, keeps the anchor on edit, and hides stale marks', () => {
  const source = '# Step 1 (build): Build\n\n**Repeat** then **Repeat**.'
  open(source)
  select(host.querySelectorAll('strong')[1]!)
  click('Comment')
  type('Clarify the second occurrence')
  click('Save comment')

  const [saved] = usePlanNotesStore.getState().notes
  const anchor = saved!.anchors![0]!
  const rendered = host.querySelector('[data-plan-step]')!.textContent!
  expect(anchor.start).toBe(rendered.lastIndexOf('Repeat'))
  let mark = host.querySelector<HTMLButtonElement>('[data-plan-note-mark]')!
  expect(mark).toBeTruthy()
  act(() => mark.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
  expect(host.querySelector('[data-plan-note]')?.classList).toContain('border-primary')
  const card = host.querySelector<HTMLElement>('[data-plan-note]')!
  const scrollIntoView = vi.fn()
  card.scrollIntoView = scrollIntoView
  act(() => mark.click())
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  expect(document.activeElement).toBe(card)

  click('Edit')
  type('Updated comment')
  act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(usePlanNotesStore.getState().notes[0]).toMatchObject({ text: 'Updated comment', anchors: [anchor] })
  mark = host.querySelector<HTMLButtonElement>('[data-plan-note-mark]')!
  expect(mark).toBeTruthy()

  open(source.replace('then', 'after'))
  expect(host.querySelector('[data-plan-note-mark]')).toBeNull()
  expect(host.textContent).toContain('Updated comment')
})
