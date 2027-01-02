import type { Node } from 'web-tree-sitter'
import type { SymbolKind, SymbolModifier, SymbolParameter } from '../../../types/symbols'
import { symbolLimits } from '../../../types/symbols.ts'
import { validName } from './symbolIndex.ts'

const identifiers = new Set(['identifier', 'type_identifier', 'property_identifier', 'private_property_identifier'])
export function identifier(node: Node | null) {
  if (!node || !identifiers.has(node.type) || node.endIndex - node.startIndex > symbolLimits.name) return null
  const name = node.text
  return validName(name) ? name : null
}

function token(node: Node, type: string) {
  for (let i = 0; i < Math.min(node.childCount, 24); i++) {
    if (node.child(i)?.type === type) return true
  }
  return false
}

const allowed = new Map<string, SymbolKind>([
  ['function_definition', 'function'], ['class_definition', 'class'], ['lambda', 'function'],
  ['function_declaration', 'function'], ['generator_function_declaration', 'function'],
  ['function_expression', 'function'], ['generator_function', 'function'], ['arrow_function', 'function'],
  ['class_declaration', 'class'], ['abstract_class_declaration', 'class'], ['class', 'class'],
  ['method_definition', 'method'], ['function_signature', 'signature'], ['method_signature', 'signature'],
  ['abstract_method_signature', 'signature'], ['interface_declaration', 'interface'],
  ['type_alias_declaration', 'type'], ['enum_declaration', 'enum'], ['internal_module', 'namespace'],
  ['module', 'namespace'], ['object', 'object'],
])

function binding(node: Node) {
  const parent = node.parent
  if (!parent) return
  // Recovery can bind a later named expression across an erroneous initializer.
  if (parent.hasError && parent.type === 'variable_declarator' &&
      parent.children.some(child => child.isError && child.endIndex <= node.startIndex)) return
  if (parent.type === 'variable_declarator' && parent.childForFieldName('value')?.id === node.id) {
    return { name: parent.childForFieldName('name'), declaration: parent }
  }
  if ((parent.type === 'assignment_expression' || parent.type === 'assignment') &&
      parent.childForFieldName('right')?.id === node.id) {
    return { name: parent.childForFieldName('left'), declaration: parent }
  }
}

// JSX evidence is limited to a direct expression body or a direct return.
function returnsJsx(node: Node) {
  const body = node.childForFieldName('body')
  if (!body) return false
  function jsx(value: Node | null) {
    if (value?.type === 'parenthesized_expression') value = value.firstNamedChild
    return value?.type === 'jsx_element' || value?.type === 'jsx_self_closing_element'
  }
  if (jsx(body)) return true
  for (let i = 0; i < Math.min(body.namedChildCount, 64); i++) {
    const child = body.namedChild(i)
    if (child?.type === 'return_statement' && jsx(child.firstNamedChild)) return true
  }
  return false
}

function hasMethod(node: Node) {
  const cursor = node.walk()
  try {
    if (cursor.gotoFirstChild()) do {
      if (cursor.currentNode.type === 'method_definition') return true
    } while (cursor.gotoNextSibling())
    return false
  } finally { cursor.delete() }
}

export function definition(node: Node, python: boolean, owner?: SymbolKind, directOwner = false) {
  const type = node.type
  let kind = allowed.get(type)
  if (!kind || (python && type === 'module')) return
  const modifiers: SymbolModifier[] = []
  const decorators: string[] = []
  let limited = false
  let name = node.childForFieldName('name')
  let declaration = node
  const parent = node.parent

  if (python) {
    if (type === 'lambda') {
      const bound = binding(node)
      if (!bound) return
      name = bound.name
      declaration = bound.declaration
    }
    if (type === 'function_definition' && owner === 'class') kind = identifier(name) === '__init__' ? 'constructor' : 'method'
    if (parent?.type === 'decorated_definition') {
      declaration = parent
      for (let i = 0; i < parent.namedChildCount; i++) {
        const decorator = parent.namedChild(i)
        if (decorator?.type !== 'decorator') continue
        if (decorators.length === 12) { limited = true; break }
        const expression = decorator.firstNamedChild
        const direct = identifier(expression)
        decorators.push(direct ?? 'complex')
        if (kind === 'method' || kind === 'constructor') {
          if (direct === 'staticmethod') modifiers.push('static')
          if (direct === 'classmethod') modifiers.push('classmethod')
        }
      }
    }
  } else {
    if (['function_expression', 'generator_function', 'arrow_function', 'class', 'object'].includes(type)) {
      const bound = binding(node)
      if (kind === 'object' && (!bound || !hasMethod(node))) return
      if (bound) {
        name = bound.name
        declaration = bound.declaration
      } else if (!name) return
    }
    if (type === 'method_definition') {
      if (parent?.type === 'class_body' && owner !== 'class') return
      if (parent?.type === 'object' && (owner !== 'object' || !directOwner)) return
      if (token(node, 'get')) kind = 'getter'
      else if (token(node, 'set')) kind = 'setter'
      else if (owner === 'class' && identifier(name) === 'constructor' && !token(node, 'static')) kind = 'constructor'
    }
    if (token(node, 'static')) modifiers.push('static')
    if (type.startsWith('generator_') || token(node, '*')) modifiers.push('generator')
    if (type.startsWith('abstract_')) modifiers.push('abstract')
    if (kind === 'function' && returnsJsx(node)) modifiers.push('jsx-return')
    let wrapper = declaration.parent
    if (wrapper?.type === 'lexical_declaration' || wrapper?.type === 'variable_declaration') wrapper = wrapper.parent
    if (wrapper?.type === 'ambient_declaration') {
      modifiers.push('declaration')
      wrapper = wrapper.parent
    }
    if (wrapper?.type === 'export_statement') {
      modifiers.push('export')
      if (token(wrapper, 'default')) modifiers.push('default')
    }
    if (['signature', 'type', 'interface'].includes(kind)) modifiers.push('declaration')
  }
  if (token(node, 'async')) modifiers.push('async')
  if (node.childForFieldName('type_parameters')) modifiers.push('generic')
  return { kind, name, declaration, modifiers: [...new Set(modifiers)], decorators, limited }
}

function parameter(node: Node): SymbolParameter {
  const hasDefault = !!node.childForFieldName('value') || node.type === 'assignment_pattern'
  let pattern = node.childForFieldName('name') ?? node.childForFieldName('pattern') ??
    node.childForFieldName('left') ?? (node.type === 'typed_parameter' ? node.firstNamedChild : node)
  const rest = !!pattern && ['list_splat_pattern', 'dictionary_splat_pattern', 'rest_pattern'].includes(pattern.type)
  if (rest) pattern = pattern!.firstNamedChild
  const name = identifier(pattern)
  return { name, rest, optional: node.type === 'optional_parameter', hasDefault, complex: !name }
}

export function parameters(node: Node, kind: SymbolKind) {
  const items: SymbolParameter[] = []
  const list = node.childForFieldName('parameters')
  const single = node.childForFieldName('parameter')
  if (single) return { parameters: [parameter(single)], parameterCount: 1 }
  if (!list) return { parameters: items, parameterCount: node.type === 'lambda' ? 0 : null }
  if (kind === 'class') return { parameters: items, parameterCount: null }
  let parameterCount = 0
  const cursor = list.walk()
  try {
    if (cursor.gotoFirstChild()) do {
      const child = cursor.currentNode
      if (!child.isNamed || child.isExtra || child.isMissing ||
          ['keyword_separator', 'positional_separator', 'comment'].includes(child.type)) continue
      parameterCount++
      if (items.length < symbolLimits.parameters) items.push(parameter(child))
    } while (cursor.gotoNextSibling())
  } finally { cursor.delete() }
  return { parameters: items, parameterCount }
}
