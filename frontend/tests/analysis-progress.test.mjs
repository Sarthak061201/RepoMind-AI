import test from 'node:test'
import assert from 'node:assert/strict'
import { progressView } from '../src/features/analysis/progress.ts'

const snapshot = {
  status: 'fetching', currentStep: '', processedFiles: 0, totalFiles: null, percentage: null,
}

test('idle is hidden and unknown counts stay indeterminate without a message', () => {
  assert.equal(progressView({ ...snapshot, status: 'idle' }), null)
  assert.deepEqual(progressView(snapshot), {
    active: true, title: 'Retrieving repository files', files: '0 files processed',
    percentage: undefined, message: undefined,
  })
})

test('a zero file total is meaningful and never used as a divisor', () => {
  const result = progressView({ ...snapshot, totalFiles: 0 })
  assert.equal(result.files, '0 of 0 files')
  assert.equal(result.percentage, undefined)
})

test('valid percentages and current step come from the provider', () => {
  for (const percentage of [0, 37.5, 100]) {
    const result = progressView({ ...snapshot, status: 'analyzing', percentage,
      currentStep: 'Completing analysis', processedFiles: 4, totalFiles: 5 })
    assert.equal(result.title, 'Completing analysis')
    assert.equal(result.percentage, percentage)
    assert.equal(result.files, '4 of 5 files')
    assert.equal(result.active, true)
  }
})

test('invalid percentages never signal completion', () => {
  for (const percentage of [-1, 101, NaN, Infinity, '50']) {
    assert.equal(progressView({ ...snapshot, percentage }).percentage, undefined)
  }
})

test('terminal states override stale steps and disable cancellation', () => {
  for (const [status, title] of [['failed', 'Analysis failed'], ['cancelled', 'Analysis cancelled'],
    ['completed', 'Analysis complete']]) {
    const view = progressView({ ...snapshot, status, currentStep: 'Parsing source code',
      message: status === 'failed' ? 'Unable to retrieve files.' : undefined })
    assert.equal(view.active, false)
    assert.equal(view.title, title)
    assert.equal(view.message, status === 'failed' ? 'Unable to retrieve files.' : undefined)
  }
})
