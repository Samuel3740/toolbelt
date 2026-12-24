import { expect, test } from 'claude-code/testing'
import { titleOf } from './register'

test('title: custom beats ai beats first prompt', () => {
  const user = JSON.stringify({ type: 'user', message: { content: 'first\nprompt' } })
  const ai = JSON.stringify({ type: 'ai-title', aiTitle: 'AI' })
  const custom = JSON.stringify({ type: 'custom-title', customTitle: 'Mine' })
  expect(titleOf(`broken{\n${user}`)).toBe('first prompt')
  expect(titleOf(`${user}\n${ai}`)).toBe('AI')
  expect(titleOf(`${custom}\n${ai}`)).toBe('Mine')
  expect(titleOf('')).toBe(undefined)
})
