const types = new Map<string, string>()
for (const [type, suffixes] of [
  ['Python', 'py pyw pyi'], ['JavaScript', 'js cjs mjs'], ['TypeScript', 'ts mts cts'],
  ['JSX', 'jsx'], ['TSX', 'tsx'], ['Java', 'java'], ['C', 'c h'], ['C++', 'cpp cc cxx hpp hh'],
  ['C#', 'cs'], ['Go', 'go'], ['Rust', 'rs'], ['PHP', 'php'], ['Ruby', 'rb'],
  ['Kotlin', 'kt kts'], ['Swift', 'swift'], ['HTML', 'html htm'], ['CSS', 'css'],
  ['SQL', 'sql'], ['Shell', 'sh bash zsh'], ['PowerShell', 'ps1 psm1 psd1'],
  ['JSON', 'json jsonc'], ['YAML', 'yaml yml'], ['TOML', 'toml'], ['XML', 'xml'],
  ['SCSS', 'scss'], ['Sass', 'sass'], ['Vue', 'vue'], ['Svelte', 'svelte'],
  ['Lua', 'lua'], ['Dart', 'dart'], ['R', 'r'], ['MDX', 'mdx'], ['reStructuredText', 'rst'],
  ['Markdown', 'md markdown'], ['Text', 'txt text'], ['INI', 'ini'],
]) {
  for (const suffix of suffixes.split(' ')) types.set(suffix, type)
}

const names = new Map([
  ['.editorconfig', 'EditorConfig'],
  ['dockerfile', 'Dockerfile'], ['makefile', 'Makefile'], ['gnumakefile', 'Makefile'],
  ['.gitignore', 'Git configuration'], ['.gitattributes', 'Git configuration'],
  ['.gitmodules', 'Git configuration'], ['.gitconfig', 'Git configuration'],
])

export function fileType(name: string) {
  const lower = name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const extension = dot > 0 && dot < lower.length - 1 ? lower.slice(dot + 1) : null
  return { extension, inferredType: names.get(lower) ?? types.get(extension ?? '') ?? 'Unknown' }
}
