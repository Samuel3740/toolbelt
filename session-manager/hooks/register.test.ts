import { expect, test } from 'claude-code/testing'
import { folderOf, openElsewhere, titleOf } from './register'

test('title: custom beats ai beats first prompt', () => {
  const user = JSON.stringify({ type: 'user', message: { content: 'first\nprompt' } })
  const ai = JSON.stringify({ type: 'ai-title', aiTitle: 'AI' })
  const custom = JSON.stringify({ type: 'custom-title', customTitle: 'Mine' })
  expect(titleOf(`broken{\n${user}`)).toBe('first prompt')
  expect(titleOf(`${user}\n${ai}`)).toBe('AI')
  expect(titleOf(`${custom}\n${ai}`)).toBe('Mine')
  expect(titleOf('')).toBe(undefined)
})

test('folder: the one the project is named after, else the first seen', () => {
  const at = (cwd: string) => JSON.stringify({ cwd })
  expect(folderOf(`${at('C:\\a')}\n${at('C:\\a\\b')}`, 'C--a-b')).toBe('C:\\a\\b')
  expect(folderOf(at('/x'), 'other')).toBe('/x')
  expect(folderOf('', 'C--a')).toBe('C--a')
})

// The test engine cannot swap conversations, so the trip runs on a plain stand-in for `$`.
const trip = async (isMoved: boolean) => {
  const steps: string[] = []
  let id = 'now'
  let project = 'here'
  const engine = {
    session: {
      id: async () => id,
      info: async () => ({ transcriptPath: `C:\\r\\${project}\\${id}.jsonl` }),
      load: async (e: { id?: string }) => { id = e.id ?? 'blank'; steps.push(id); return { id } },
    },
    command: { run: async (e: { args: string }) => { steps.push(`cd ${e.args}`); if (isMoved) project = 'there' } },
    fs: { remove: async (path: string) => { steps.push(`rm ${path}`) } },
  }
  const row = { key: 'there/far', where: '/there', title: '', when: '', isCurrent: false, isAgent: false, isLocked: false }
  const error = await openElsewhere(engine, '/r', row).then(() => '', (e: Error) => e.message)
  return { steps: steps.join(), error }
}

test('another project: a blank conversation makes the trip and is cleaned up', async () => {
  expect(await trip(true)).toEqual({ steps: 'blank,cd /there,far,rm /r/there/blank.jsonl', error: '' })
})

test('another project: a declined move returns to the conversation left', async () => {
  const { steps, error } = await trip(false)
  expect(steps).toBe('blank,cd /there,now,rm /r/here/blank.jsonl')
  expect(error).toContain('Stayed here')
})
