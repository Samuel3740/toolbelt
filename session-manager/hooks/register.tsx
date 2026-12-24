import type { Register } from 'claude-code'

const PANE = 'sessions'
const CHUNK = 65536
type Row = { id: string; title: string; when: string; isCurrent: boolean }

export const titleOf = (text: string): string | undefined => {
  let named: string | undefined
  let generated: string | undefined
  let prompt: string | undefined
  for (const line of text.split('\n')) {
    let r: any
    try { r = JSON.parse(line) } catch { continue }
    if (r?.type === 'custom-title') named = r.customTitle
    else if (r?.type === 'ai-title') generated = r.aiTitle
    else if (!prompt && r?.type === 'user' && !r.isMeta && typeof r.message?.content === 'string' && !r.message.content.startsWith('<'))
      prompt = r.message.content
  }
  return (named ?? generated ?? prompt)?.replace(/[\x00-\x1f\x7f]+/g, ' ').slice(0, 80)
}

async function load($: any) {
  const current = await $.session.id()
  const dir: string = (await $.session.info()).transcriptPath.replace(/[\\/][^\\/]+$/, '')
  const files = (await $.fs.list(dir))
    .filter((f: any) => f.kind === 'file' && f.name.endsWith('.jsonl'))
    .sort((a: any, b: any) => b.mtimeMs - a.mtimeMs)
    .slice(0, 100) // shortcut: newest 100 only, add paging if that is not enough
  const rows: Row[] = await Promise.all(files.map(async (f: any) => {
    const id = f.name.slice(0, -6)
    const path = `${dir}/${f.name}`
    let title: string | undefined
    try {
      // Titles are appended late and the first prompt sits early: read both ends.
      const tail = await $.fs.read(path, { offset: Math.max(0, f.size - CHUNK), length: CHUNK })
      const head = f.size > CHUNK ? await $.fs.read(path, { length: CHUNK }) : ''
      title = titleOf(`${head}\n${tail}`)
    } catch {}
    const d = new Date(f.mtimeMs)
    const two = (n: number) => String(n).padStart(2, '0')
    const when = `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
    return { id, title: title ?? id, when, isCurrent: id === current }
  }))
  return { rows, dir }
}

export const register: Register = on => {
  let rows: Row[] = []
  let dir = ''

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'sessions', description: 'List, resume and delete sessions' })
    return next(e)
  })

  on('command.run', { command: 'sessions' }, async $ => {
    ;({ rows, dir } = await load($))
    await $.ui.open({ id: PANE, title: 'Sessions', placement: 'full', focus: true, closeOnEscape: true })
    return { text: 'Opened the session list.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Client } = $.ui.resolve(e) as any
    if (!Client) return <Box><Text>Terminal only.</Text></Box>
    return <Client key="list" module="./list.tsx" props={{ rows, note: '' }} autoFocus />
  })

  on('ui.message', async ($, e, next) => {
    if (e.requestId !== PANE) return next(e)
    const data = e.data as { id: string; action: string }
    let note = ''
    try {
      // Only ids from the listing are acted on, never a path out of the message.
      const row = rows.find(r => r.id === data.id)
      if (!row || row.isCurrent) return { props: { rows, note: 'Not available for this session.' } }
      if (data.action === 'delete') {
        await $.fs.remove(`${dir}/${row.id}.jsonl`)
        ;({ rows, dir } = await load($))
        note = `Deleted: ${row.title}`
      } else if (data.action === 'open') {
        const result = await $.session.load({ id: row.id })
        if (result.skip !== undefined) note = result.skip
        else await $.ui.close({ id: PANE })
      }
    } catch (error) {
      note = `Failed: ${error instanceof Error ? error.message : String(error)}`
    }
    return { props: { rows, note } }
  })
}
