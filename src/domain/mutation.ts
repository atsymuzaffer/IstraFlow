// Parse a small SQL grammar. The server reconstructs the command from identifiers
// and bound parameters, never executing the input string.
export interface Mutation {
  connection: string
  each?: string
  statement: string
}
export type Binding = { column: string; key: string }
export function parseMutation(source: string): WriteMapping {
  const tokens: string[] = []
  const lexer = /\s+|\[[\p{L}_][\p{L}\d_ ]*\]|@?[\p{L}_][\p{L}\d_]*|[=,();]/uy
  const bad = (): never => {
    throw new Error('SQL biçimini kontrol edin. Değerler için @alan, UPDATE ve DELETE için WHERE kullanın.')
  }
  for (let i = 0; i < source.length; ) {
    lexer.lastIndex = i
    const token = lexer.exec(source)?.[0] || bad()
    if (token.trim()) tokens.push(token)
    i += token.length
  }
  let index = 0
  const accept = (s: string) => {
    if (tokens[index]?.toUpperCase() !== s) return false
    index++
    return true
  }
  const expect = (s: string) => accept(s) || bad()
  function identifier() {
    const value = tokens[index++] || bad()
    return /^[\p{L}_]/u.test(value) ? value : value.startsWith('[') ? value.slice(1, -1) : bad()
  }
  function parameter() {
    const value = tokens[index++] || bad()
    return value.startsWith('@') ? value.slice(1) : bad()
  }
  function pair(): Binding {
    const column = identifier()
    expect('=')
    return { column, key: parameter() }
  }
  function list<T>(next: () => T, separator = ',') {
    const result = [next()]
    while (accept(separator)) result.push(next())
    return result
  }
  const operation = accept('INSERT')
    ? 'INSERT'
    : accept('UPDATE')
      ? 'UPDATE'
      : accept('DELETE')
        ? 'DELETE'
        : bad()
  if (operation === 'INSERT') expect('INTO')
  if (operation === 'DELETE') expect('FROM')
  const table = identifier()
  let bindings: Binding[] = []
  let where: Binding[] = []
  if (operation === 'INSERT') {
    expect('(')
    const names = list(identifier)
    expect(')')
    expect('VALUES')
    expect('(')
    const params = list(parameter)
    expect(')')
    if (names.length !== params.length) bad()
    bindings = names.map((column, i) => ({ column, key: params[i] }))
  } else {
    if (operation === 'UPDATE') {
      expect('SET')
      bindings = list(pair)
    }
    expect('WHERE')
    where = list(pair, 'AND')
  }
  accept(';')
  if (
    index !== tokens.length ||
    new Set(bindings.map((b) => b.column.toLowerCase())).size !== bindings.length
  )
    bad()
  return { operation, table, bindings, where }
}

export interface WriteMapping {
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  table: string
  bindings: Binding[]
  where: Binding[]
}

export function renderMutation({ operation, table, bindings, where }: WriteMapping) {
  const name = (s: string) => {
    if (!/^[\p{L}_][\p{L}\d_ ]*$/u.test(s)) throw new Error('Geçersiz tablo veya sütun adı.')
    return '[' + s + ']'
  }
  const variable = (b: Binding) => {
    if (!/^[\p{L}_][\p{L}\d_]*$/u.test(b.key)) throw new Error('Geçerli bir form değişkeni seçin.')
    return '@' + b.key
  }
  const assign = (b: Binding) => name(b.column) + ' = ' + variable(b)
  if (operation !== 'DELETE' && !bindings.length) throw new Error('Yazmak için en az bir sütun eşleyin.')
  if (operation !== 'INSERT' && !where.length) throw new Error('Hedef kaydı seçmek için bir koşul ekleyin.')
  const text =
    operation === 'INSERT'
      ? 'INSERT INTO ' +
        name(table) +
        ' (' +
        bindings.map((b) => name(b.column)).join(', ') +
        ')\nVALUES (' +
        bindings.map(variable).join(', ') +
        ')'
      : (operation === 'DELETE'
          ? 'DELETE FROM ' + name(table)
          : 'UPDATE ' + name(table) + '\nSET ' + bindings.map(assign).join(', ')) +
        '\nWHERE ' +
        where.map(assign).join(' AND ')
  parseMutation(text)
  return text
}
