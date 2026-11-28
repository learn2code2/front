import { parse } from 'acorn'
import type { Expression, Program, Statement } from 'estree'
import type { Concept } from '../types/world.ts'
import { expected } from './worlds.ts'

export interface Step { line: number; index: number | null; total: number | null }
type Value = number | boolean

export function runProgram(source: string, data: number[], record = false) {
  if (source.length > 3000) throw new Error('El código admite hasta 3000 caracteres.')
  const program = parse(source, { ecmaVersion: 2022, locations: true }) as Program
  const scopes: Map<string, Value>[] = [new Map()]
  const steps: Step[] = []
  let remaining = 1000

  function tick() {
    if (--remaining < 0) throw new Error('El programa no termina. Revisa cómo cambia el índice del bucle.')
  }

  const find = (name: string) => scopes.findLast((scope) => scope.has(name))
  function get(name: string) {
    const scope = find(name)
    if (!scope) throw new Error(`La variable «${name}» no está definida.`)
    return scope.get(name)!
  }
  function put(name: string, value: Value) {
    const scope = find(name)
    if (!scope) throw new Error(`Declara «${name}» con let antes de asignarle un valor.`)
    scope.set(name, value)
    return value
  }
  function scoped(action: () => void) {
    scopes.push(new Map())
    try { action() } finally { scopes.pop() }
  }
  function number(value: Value | undefined) {
    return typeof value === 'number' ? value : null
  }
  function trace(line: number) {
    if (record) steps.push({ line, index: number(find('i')?.get('i')), total: number(find('total')?.get('total')) })
  }
  function unsupported(node: { type: string; loc?: { start: { line: number } } | null }): never {
    throw new Error(`Construcción no admitida en la línea ${node.loc?.start.line ?? '?'}: ${node.type}.`)
  }

  function expression(node: Expression): Value {
    tick()
    switch (node.type) {
      case 'Literal':
        if (typeof node.value === 'number' || typeof node.value === 'boolean') return node.value
        break
      case 'Identifier':
        return get(node.name)
      case 'MemberExpression': {
        if (node.object.type !== 'Identifier' || node.object.name !== 'datos') break
        if (!node.computed && node.property.type === 'Identifier' && node.property.name === 'length') return data.length
        if (!node.computed || node.property.type === 'PrivateIdentifier') break
        const index = expression(node.property)
        if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= data.length) {
          throw new Error(`Índice ${index} fuera del array. Fuera del array no hay suelo.`)
        }
        return data[index]
      }
      case 'UnaryExpression':
        if (node.operator === '-') return -Number(expression(node.argument))
        if (node.operator === '!') return !expression(node.argument)
        break
      case 'BinaryExpression': {
        if (node.left.type === 'PrivateIdentifier') break
        const left = expression(node.left)
        const right = expression(node.right)
        switch (node.operator) {
          case '+': return Number(left) + Number(right)
          case '-': return Number(left) - Number(right)
          case '*': return Number(left) * Number(right)
          case '%': return Number(left) % Number(right)
          case '<': return left < right
          case '<=': return left <= right
          case '>': return left > right
          case '>=': return left >= right
          case '===': return left === right
          case '!==': return left !== right
        }
        break
      }
      case 'AssignmentExpression': {
        if (node.left.type !== 'Identifier') break
        const name = node.left.name
        const right = expression(node.right)
        if (node.operator === '=') return put(name, right)
        if (node.operator === '+=') return put(name, Number(get(name)) + Number(right))
        if (node.operator === '-=') return put(name, Number(get(name)) - Number(right))
        break
      }
      case 'UpdateExpression': {
        if (node.argument.type !== 'Identifier') break
        const name = node.argument.name
        const previous = Number(get(name))
        const next = previous + (node.operator === '++' ? 1 : -1)
        put(name, next)
        return node.prefix ? next : previous
      }
    }
    return unsupported(node)
  }

  function statement(node: Statement): void {
    tick()
    const line = node.loc!.start.line
    switch (node.type) {
      case 'VariableDeclaration':
        if (node.kind !== 'let') return unsupported(node)
        for (const { id, init } of node.declarations) {
          if (id.type !== 'Identifier' || id.name === 'datos' || !init) return unsupported(node)
          scopes.at(-1)!.set(id.name, expression(init))
        }
        trace(line)
        return
      case 'BlockStatement':
        scoped(() => node.body.forEach(statement))
        return
      case 'ExpressionStatement':
        expression(node.expression)
        trace(line)
        return
      case 'IfStatement':
        if (expression(node.test)) statement(node.consequent)
        else if (node.alternate) statement(node.alternate)
        trace(line)
        return
      case 'ForStatement':
        scoped(() => {
          if (node.init?.type === 'VariableDeclaration') statement(node.init)
          else if (node.init) expression(node.init)
          while (true) {
            tick()
            trace(line)
            if (node.test && !expression(node.test)) break
            statement(node.body)
            if (node.update) expression(node.update)
          }
        })
        return
      case 'EmptyStatement':
        return
      default:
        return unsupported(node)
    }
  }

  for (const node of program.body) {
    if (node.type.startsWith('Import') || node.type.startsWith('Export')) unsupported(node)
    else statement(node as Statement)
  }
  return { total: number(scopes[0].get('total')), steps }
}

export function checkProgram(source: string, concept: Concept, example: number[], exam: boolean) {
  const cases = [example, [], [-4, 7, 0, -1, 2], [9]]
  try {
    if (cases.every((data) => runProgram(source, data).total === expected(concept, data))) return null
    return exam ? 'La entrega no supera todas las pruebas.' : 'Revisa el resultado de total, también con un array vacío.'
  } catch (error) {
    return exam ? 'No se pudo validar la entrega. Revisa tu código.'
      : error instanceof Error ? error.message : 'No se pudo ejecutar el código.'
  }
}
