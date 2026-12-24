import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'session-manager', component: 'Pane', requestId: 'sessions', surface: 'terminal',
  props: { title: 'Sessions', isFocused: true, bodyColumns: 80, placement: 'full', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('the current session is marked before its file exists', async ($, on) => {
  on('command.register', () => ({ value: { command: 'sessions' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 'fresh' }))
  on('session.info', () => ({ value: { transcriptPath: '/p/fresh.jsonl' } }) as any)
  on('fs.list', () => ({ value: [] }))

  await $.command.run({ command: 'sessions', args: '' } as any)
  const ui = await $.ui.mount(PANE as any)
  expect(JSON.stringify(await ui.find({ type: 'Client' }))).toContain('"isCurrent":true')
  await ui.unmount()
})

// The engine hands a hook the resolved path, `C:\\r\\here` on Windows.
const plain = (path: string) => path.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/')

// A small disk: every path is a file, folders follow from them.
const disk = (on: any, paths: string[]) => {
  const files = new Set(paths)
  const dirs = new Set(paths.flatMap(p => p.split('/').map((_, i, all) => all.slice(0, i).join('/')).filter(Boolean)))
  on('command.register', () => ({ value: { command: 'sessions' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 'now' }))
  on('session.info', () => ({ value: { transcriptPath: '/r/here/now.jsonl' } }))
  on('fs.read', () => ({ value: '' }))
  on('fs.list', (_: any, e: any) => {
    const base = `${plain(e.path)}/`
    const entry = (kind: string) => (p: string) => ({ name: p.slice(base.length), kind, size: 1, mtimeMs: p.includes('now') ? 9 : 1, isLink: false })
    const isChild = (p: string) => p.startsWith(base) && !p.slice(base.length).includes('/')
    return { value: [...[...files].filter(isChild).map(entry('file')), ...[...dirs].filter(isChild).map(entry('dir'))] }
  })
  on('fs.remove', (_: any, e: any) => {
    if (!files.delete(plain(e.path))) dirs.delete(plain(e.path))
    return { value: undefined }
  })
  return files
}

const open = async ($: any) => {
  await $.command.run({ command: 'sessions', args: '' })
  const ui = await $.ui.mount(PANE)
  return { ui, press: async (...keys: string[]) => { for (const key of keys) await ui.key({ key, in: 'list' }) } }
}

const DISK = [
  '/r/here/now.jsonl',
  '/r/here/now/subagents/agent-n.jsonl',
  '/r/here/old.jsonl',
  '/r/here/old/tool-results/x.txt',
  '/r/here/old/subagents/agent-a.jsonl',
  '/r/here/old/subagents/agent-a.meta.json',
  '/r/here/old/subagents/agent-b.jsonl',
  '/r/here/memory/keep.md',
  '/r/there/far.jsonl',
]
const without = (...gone: string[]) => DISK.filter(p => !gone.some(g => p.startsWith(g))).sort().join()

test('the current session and its subagents cannot be deleted', async ($, on) => {
  const files = disk(on, DISK)
  const { ui, press } = await open($)
  await press('d', 'y', 'down', 'd', 'y')
  expect([...files].sort().join()).toBe(without())
  await ui.unmount()
})

test('deleting a session takes its side files and nothing else', async ($, on) => {
  const files = disk(on, DISK)
  const { ui, press } = await open($)
  await press('down', 'down', 'd', 'n')
  expect([...files].sort().join()).toBe(without())
  await press('d', 'y')
  expect([...files].sort().join()).toBe(without('/r/here/old'))
  await ui.unmount()
})

test('deleting a subagent record keeps its session', async ($, on) => {
  const files = disk(on, DISK)
  const { ui, press } = await open($)
  await press('down', 'down', 'down', 'd', 'y')
  expect([...files].sort().join()).toBe(without('/r/here/old/subagents/agent-a'))
  await ui.unmount()
})

test('a lists other projects, whose sessions can be deleted', async ($, on) => {
  const files = disk(on, DISK)
  const { ui, press } = await open($)
  const shown = async () => (await ui.findAll({ type: 'Text', in: 'list' })).map((t: any) => t.text).join('\n')
  expect(await shown()).not.toContain('[there] far')
  expect(await shown()).toContain('Press a to show sessions from all projects')
  await press('a')
  expect(await shown()).toContain('Press a to show only this project')
  expect(await shown()).toContain('[there] far')
  await press('down', 'down', 'down', 'down', 'down')
  await press('d')
  expect(await shown()).toContain('Delete "far"? there, last used')
  await press('y')
  expect([...files].sort().join()).toBe(without('/r/there/far'))
  await ui.unmount()
})
