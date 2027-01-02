import type { FileStatistics, Measurements } from '../../types/analysis'

export function measure(text: string): Measurements {
  let characters = 0, totalLines = 0, nonEmptyLines = 0, longestLine = 0
  let width = 0, sum = 0, hasText = false, afterCR = false
  function finishLine() {
    totalLines++
    if (hasText) nonEmptyLines++
    longestLine = Math.max(longestLine, width)
    sum += width
    width = 0
    hasText = false
  }
  for (const character of text) {
    characters++
    if (character === '\r' || character === '\n') {
      if (!afterCR || character !== '\n') finishLine()
    } else {
      width++
      if (!hasText && character.trim()) hasText = true
    }
    afterCR = character === '\r'
  }
  if (width) finishLine()
  return {
    sizeBytes: new TextEncoder().encode(text).byteLength, totalLines, nonEmptyLines,
    blankLines: totalLines - nonEmptyLines, characters, longestLine,
    averageLine: totalLines ? sum / totalLines : 0,
  }
}

export function summarize(files: FileStatistics[]) {
  const languageDistribution: Record<string, number> = Object.create(null)
  const extensionDistribution: Record<string, number> = Object.create(null)
  let largestProcessedFile: FileStatistics | undefined
  let longestProcessedFileByLines: FileStatistics | undefined
  let totalProcessedBytes = 0, totalLines = 0, nonEmptyLines = 0
  for (const file of files) {
    totalProcessedBytes += file.sizeBytes
    totalLines += file.totalLines
    nonEmptyLines += file.nonEmptyLines
    const language = file.inferredLanguage ?? 'Other'
    const extension = file.extension ?? '(none)'
    languageDistribution[language] = (languageDistribution[language] ?? 0) + 1
    extensionDistribution[extension] = (extensionDistribution[extension] ?? 0) + 1
    if (!largestProcessedFile || file.sizeBytes > largestProcessedFile.sizeBytes) largestProcessedFile = file
    if (!longestProcessedFileByLines || file.totalLines > longestProcessedFileByLines.totalLines) longestProcessedFileByLines = file
  }
  return {
    totalProcessedBytes, totalLines, nonEmptyLines, blankLines: totalLines - nonEmptyLines,
    largestProcessedFile, longestProcessedFileByLines, languageDistribution, extensionDistribution,
  }
}

export function percentages(processed: number, skipped: number, failed: number, queued: number, eligible: number) {
  return {
    progress: queued ? (processed + skipped + failed) * 100 / queued : 0,
    coverage: eligible ? processed * 100 / eligible : 0,
  }
}
