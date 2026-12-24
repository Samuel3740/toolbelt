import type { Register } from 'claude-code'

const PANE = 'sessions'
const CHUNK = 65536
// key: the transcript's path under the projects folder, without `.jsonl`.
export type Row = {
  key: string
  title: string
  when: string
  where: string
  isCurrent: boolean
  isAgent: boolean
  isLocked: boolean
}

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

// A session can change folder; the one its project folder is named after is where `--resume` finds it.
export const folderOf = (text: string, project: string): string => {
  const seen = [...text.matchAll(/"cwd":("(?:[^"\\]|\\.)*")/g)].map(m => JSON.parse(m[1]!) as string)
  return seen.find(cwd => cwd.replace(/[^a-zA-Z0-9]/g, '-') === project) ?? seen[0] ?? project
}

const whenOf = (ms: number) => {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

const isTranscript = (f: any) => f.kind === 'file' && f.name.endsWith('.jsonl')
const newestFirst = (a: any, b: any) => b.mtimeMs - a.mtimeMs

async function readEnds($: any, path: string, size: number): Promise<string> {
  try {
    // Titles are appended late and the first prompt sits early: read both ends.
    const tail = await $.fs.read(path, { offset: Math.max(0, size - CHUNK), length: CHUNK })
    const head = size > CHUNK ? await $.fs.read(path, { length: CHUNK }) : ''
    return `${head}\n${tail}`
  } catch {
    return ''
  }
}

async function listOrEmpty($: any, path: string): Promise<any[]> {
  try { return await $.fs.list(path) } catch { return [] }
}

async function loadAgents($: any, root: string, parent: Row): Promise<Row[]> {
  const folder = `${parent.key}/subagents`
  const files = (await listOrEmpty($, `${root}/${folder}`)).filter(isTranscript).sort(newestFirst)
  return Promise.all(files.map(async (f: any) => {
    const key = `${folder}/${f.name.slice(0, -6)}`
    let title: string | undefined
    try {
      const meta = JSON.parse(await $.fs.read(`${root}/${key}.meta.json`))
      title = titleOf(JSON.stringify({ type: 'ai-title', aiTitle: meta.description ?? meta.agentType }))
    } catch {}
    title ??= titleOf(await readEnds($, `${root}/${key}.jsonl`, f.size)) ?? f.name
    return { ...parent, key, title: title!, when: whenOf(f.mtimeMs), isCurrent: false, isAgent: true }
  }))
}

async function load($: any, isAll: boolean) {
  const current: string = await $.session.id()
  const [, root, here] = (await $.session.info()).transcriptPath.match(/^(.*)[\\/]([^\\/]+)[\\/][^\\/]+$/) as string[]
  const projects: string[] = isAll
    ? (await $.fs.list(root)).filter((f: any) => f.kind === 'dir').map((f: any) => f.name)
    : [here]
  const found = await Promise.all(projects.map(async project =>
    (await listOrEmpty($, `${root}/${project}`)).filter(isTranscript).map((f: any) => ({ ...f, project }))))
  const files = found.flat().sort(newestFirst).slice(0, 100)
  const groups = await Promise.all(files.map(async (f: any) => {
    const id = f.name.slice(0, -6)
    const text = await readEnds($, `${root}/${f.project}/${f.name}`, f.size)
    const isCurrent = id === current && f.project === here
    const row: Row = {
      key: `${f.project}/${id}`,
      title: titleOf(text) ?? id,
      when: whenOf(f.mtimeMs),
      where: folderOf(text, f.project),
      isCurrent,
      isAgent: false,
      isLocked: isCurrent,
    }
    return [row, ...await loadAgents($, root!, row)]
  }))
  // shortcut: newest 100 sessions and 200 rows (a pane's props are capped at 100,000 characters), add paging if that is not enough
  const rows = groups.flat().slice(0, 200)
  // A session that has not been written to disk yet still gets its marked row.
  if (!rows.some(r => r.isCurrent))
    rows.unshift({ key: `${here}/${current}`, title: 'New session', when: 'now        ', where: here!, isCurrent: true, isAgent: false, isLocked: true })
  return { rows, root: root!, here: here! }
}

async function removeTree($: any, path: string) {
  for (const f of await $.fs.list(path)) {
    // A link is removed itself, never followed.
    if (f.kind === 'dir' && !f.isLink) await removeTree($, `${path}/${f.name}`)
    else await $.fs.remove(`${path}/${f.name}`)
  }
  await $.fs.remove(path)
}

async function removeRow($: any, root: string, row: Row) {
  const [, folder, name] = row.key.match(/^(.*)\/([^/]+)$/) as string[]
  const beside = await $.fs.list(`${root}/${folder}`)
  // Side files first: if one fails, the transcript is still listed and can be deleted again.
  if (row.isAgent) {
    if (beside.some((f: any) => f.name === `${name}.meta.json`)) await $.fs.remove(`${root}/${row.key}.meta.json`)
  } else if (beside.some((f: any) => f.name === name && f.kind === 'dir' && !f.isLink)) await removeTree($, `${root}/${row.key}`)
  await $.fs.remove(`${root}/${row.key}.jsonl`)
}

// `/cd` takes the running conversation along, so a blank one makes the trip and this one stays in its project.
export async function openElsewhere($: any, root: string, row: Row): Promise<string | undefined> {
  const [project, id] = row.key.split('/')
  const from: string = await $.session.id()
  const blank = await $.session.load({ messages: [] })
  if (blank.skip !== undefined) return blank.skip
  let at: string | undefined
  try {
    await $.command.run({ command: 'cd', args: row.where })
    at = (await $.session.info()).transcriptPath.split(/[\\/]/).at(-2)
    if (at !== project) throw new Error(`Stayed here: did not move to ${row.where}`)
    return (await $.session.load({ id })).skip
  } catch (error) {
    if (at !== project) await $.session.load({ id: from })
    throw error
  } finally {
    // The blank conversation is ours: take its file away unless it is still the open one.
    if (at && await $.session.id() !== blank.id) await $.fs.remove(`${root}/${at}/${blank.id}.jsonl`).catch(() => {})
  }
}

export const register: Register = on => {
  let rows: Row[] = []
  let root = ''
  let here = ''
  let isAll = false

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'sessions', description: 'List, resume and delete sessions' })
    return next(e)
  })

  on('command.run', { command: 'sessions' }, async $ => {
    isAll = false
    ;({ rows, root, here } = await load($, isAll))
    await $.ui.open({ id: PANE, title: 'Sessions', placement: 'full', focus: true, closeOnEscape: true })
    return { text: 'Opened the session list.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Client } = $.ui.resolve(e) as any
    if (!Client) return <Box><Text>Terminal only.</Text></Box>
    return <Client key="list" module="./list.tsx" props={{ rows, isAll, note: '' }} autoFocus />
  })

  on('ui.message', async ($, e, next) => {
    if (e.requestId !== PANE) return next(e)
    const data = e.data as { key: string; action: string }
    let note = ''
    try {
      // Only keys from the listing are acted on, never a path out of the message.
      const row = rows.find(r => r.key === data.key)
      if (data.action === 'scope') {
        isAll = !isAll
        ;({ rows, root, here } = await load($, isAll))
      } else if (!row || row.isLocked) note = 'Not available for this session.'
      else if (data.action === 'delete') {
        try {
          await removeRow($, root, row)
          note = `Deleted: ${row.title}`
        } finally {
          ;({ rows, root, here } = await load($, isAll))
        }
      } else if (data.action === 'open') {
        const [project, id] = row.key.split('/')
        if (row.isAgent) note = 'A subagent record cannot be resumed. Resume its session instead.'
        else {
          // A queued command waits for the pane to close, so it goes first and a failure is a toast.
          await $.ui.close({ id: PANE })
          try {
            const skip = project === here ? (await $.session.load({ id: id! })).skip : await openElsewhere($, root, row)
            if (skip) $.ui.toast(skip)
          } catch (error) {
            $.ui.toast(error instanceof Error ? error.message : String(error))
          }
        }
      }
    } catch (error) {
      note = `Failed: ${error instanceof Error ? error.message : String(error)}`
    }
    return { props: { rows, isAll, note } }
  })
}
