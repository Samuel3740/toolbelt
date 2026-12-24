import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'session-manager', component: 'Pane', requestId: 'sessions', surface: 'terminal',
  props: { title: 'Sessions', isFocused: true, bodyColumns: 80, placement: 'full', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('d then y deletes the other session, never the current one', async ($, on) => {
  const removed: string[] = []
  let files = ['now.jsonl', 'old.jsonl']
  on('command.register', () => ({ value: { command: 'sessions' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 'now' }))
  on('session.info', () => ({ value: { transcriptPath: '/p/now.jsonl' } }) as any)
  on('fs.list', () => ({ value: files.map((name, i) => ({ name, kind: 'file', size: 10, mtimeMs: 2000 - i, isLink: false })) }))
  on('fs.read', () => ({ value: '' }))
  on('fs.remove', (_, e: any) => { removed.push(e.path); files = ['now.jsonl']; return { value: undefined } as any })

  await $.command.run({ command: 'sessions', args: '' } as any)
  const ui = await $.ui.mount(PANE as any)
  const press = (k: string) => (ui as any).key({ key: k, in: 'list' } as any)

  await press('d')
  await press('y')
  expect(removed.length).toBe(0)

  await press('down')
  await press('d')
  await press('y')
  expect(removed.join()).toMatch(/old\.jsonl$/)
  await ui.unmount()
})
