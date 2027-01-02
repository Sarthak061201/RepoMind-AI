import { fileType } from '../../utils/fileType.ts'
import type { Extension } from '@codemirror/state'

export function editorLanguage(name: string, content: string) {
  if (content.length > 200_000) return null
  let start = 0
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '\n' || content[i] === '\r') start = i + 1
    if (i - start >= 8000) return null
  }
  const language = fileType(name).inferredType
  return ['JavaScript', 'JSX', 'TypeScript', 'TSX', 'Python', 'JSON', 'HTML', 'CSS',
    'Markdown', 'Java', 'C', 'C++'].includes(language) ? language : null
}

export async function loadLanguage(language: string): Promise<Extension> {
  switch (language) {
    case 'JSX': case 'TSX': case 'JavaScript': case 'TypeScript':
      return (await import('@codemirror/lang-javascript')).javascript({
        typescript: language === 'TypeScript' || language === 'TSX',
        jsx: language === 'JSX' || language === 'TSX',
      })
    case 'Python': return (await import('@codemirror/lang-python')).python()
    case 'JSON': return (await import('@codemirror/lang-json')).json()
    case 'HTML': return (await import('@codemirror/lang-html')).html()
    case 'CSS': return (await import('@codemirror/lang-css')).css()
    case 'Markdown': return (await import('@codemirror/lang-markdown')).markdown()
    case 'Java': return (await import('@codemirror/lang-java')).java()
    case 'C': case 'C++': return (await import('@codemirror/lang-cpp')).cpp()
    default: return []
  }
}
