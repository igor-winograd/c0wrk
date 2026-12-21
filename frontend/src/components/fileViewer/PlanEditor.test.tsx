// @vitest-environment jsdom
import { it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { EditorView } from '@codemirror/view'
import { writeFile } from '@/api/files'
import { PlanEditor } from './PlanEditor'

vi.mock('@/api/files', () => ({ writeFile: vi.fn(() => Promise.resolve()) }))

it('flushes a field edit while preserving the published step dependencies', async () => {
  const plan = '# Step 1 (impl): First\n\n**What**: Add the button\n\n**Where**: ...\n\n**How**: ...\n\n**Acceptance Criteria**: ...\n\n' +
    '# Step 2: Second\n\nDepends on: impl\n\n**What**: Legacy what\n\n**Where**: ...\n\n**How**: ...\n\n**Acceptance Criteria**: ...\n'
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<PlanEditor content={plan} path="plan.md" />) })
  const field = container.querySelector<HTMLElement>('[aria-label="Step 2 What"]')!
  const editor = EditorView.findFromDOM(field)!
  act(() => {
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: 'Updated what' } })
  })
  act(() => { root.unmount() })
  container.remove()

  expect(writeFile).toHaveBeenCalledExactlyOnceWith('', 'plan.md', plan.replace('Legacy what', 'Updated what'))
})
