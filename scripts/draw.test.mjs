// Run with: node --test scripts/draw.test.mjs
// The workflow runs this before every redraw, so a broken script never replaces a good picture.
import test from 'node:test'
import assert from 'node:assert/strict'
import { moon, sky } from './draw.mjs'

const day = (i) => moon(Date.UTC(2026, 0, 1 + i))

test('moon matches two eclipses', () => {
  assert.ok(moon(Date.UTC(2024, 3, 8, 18, 21)).lit < 0.02) // total solar eclipse, so a new moon
  assert.ok(moon(Date.UTC(2025, 2, 14, 6, 55)).lit > 0.98) // total lunar eclipse, so a full moon
  assert.ok(moon(Date.UTC(2025, 2, 8)).phase < 0.5 && moon(Date.UTC(2025, 2, 20)).phase > 0.5) // growing, then shrinking
})

test('the picture draws for every phase in both themes, with no numbers or dates in it', () => {
  for (const theme of ['dark', 'light'])
    for (let i = 0; i < 30; i++) {
      const svg = sky(theme, day(i))
      assert.ok(svg.startsWith('<svg') && svg.trimEnd().endsWith('</svg>'))
      assert.ok(!/NaN|undefined|Infinity|% lit|2026/.test(svg))
    }
})

test('the picture changes every day, so the daily job always has something to commit', () => {
  for (let i = 0; i < 90; i++) assert.notEqual(sky('dark', day(i)), sky('dark', day(i + 1)))
})
