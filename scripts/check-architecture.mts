import { globSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'
import config from '../tsconfig.json' with { type: 'json' }
import { isMain } from './lib/read-only.mts'

function checkCycles(graph: Map<string, Set<string>>) {
  const visited = new Set<string>()
  function visit(node: string, stack: string[]) {
    if (stack.includes(node)) throw new Error([...stack, node].join(' → '))
    if (visited.has(node)) return
    graph.get(node)?.forEach(target => visit(target, [...stack, node]))
    visited.add(node)
  }
  for (const node of graph.keys()) visit(node, [])
}

// Vite のルート絶対パスと tsconfig の別名も、相対 import と同じ実ファイルに解決する。
function sourceResolver(root: string) {
  const aliases = Object.entries(config.compilerOptions.paths)
    .filter(([, paths]) => paths.some(path => !path.includes('node_modules')))
    .map(([pattern, paths]) => ({ prefix: pattern.replace(/\*$/, ''), base: paths[0].replace(/\*$/, '') }))
  return (file: string, specifier: string) => {
    const [path] = specifier.split(/[?#]/)
    const alias = aliases.find(({ prefix }) => path.startsWith(prefix))
    if (!alias && !path.startsWith('.')) return null
    const base = alias ? join(alias.base, path.slice(alias.prefix.length)) : join(dirname(file), path)
    if (base.endsWith('.css')) return base
    const result = ts.resolveModuleName(resolve(root, base), resolve(root, file), {
      moduleResolution: ts.ModuleResolutionKind.Bundler,
    }, ts.sys)
    return result.resolvedModule && relative(root, result.resolvedModule.resolvedFileName)
  }
}

export function checkArchitecture(root: string) {
  const resolveSource = sourceResolver(root)
  const files = new Set(globSync('src/**/*.{ts,tsx,mts,js,jsx,mjs,css}', { cwd: root }).filter(file => !file.includes('.test.')))
  const edges = new Map<string, Set<string>>()
  const features = new Map<string, Set<string>>()
  const featureOf = (file: string) => file.match(/^src\/features\/([^/]+)\//)?.[1]

  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    const imports = file.endsWith('.css')
      ? [...source.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)/g)].map(match => match[1])
      : ts.preProcessFile(source, true, true).importedFiles.map(ref => ref.fileName)
    for (const match of source.matchAll(/new\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) imports.push(match[1])
    const targets = new Set<string>()
    edges.set(file, targets)
    const from = featureOf(file)
    if (from && !features.has(from)) features.set(from, new Set())
    for (const path of imports) {
      const target = resolveSource(file, path)
      if (target === null) continue
      if (!target || !files.has(target)) throw new Error(`参照先がありません ${file} → ${path}`)
      targets.add(target)
      const to = featureOf(target)
      if (file.startsWith('src/shared/') && !target.startsWith('src/shared/')) throw new Error(`shared の依存違反 ${file} → ${target}`)
      if (from && target.startsWith('src/app/')) throw new Error(`app への逆参照 ${file} → ${target}`)
      if (to && to !== from) {
        if (!/^src\/features\/[^/]+\/(index|ui|public)\.ts$/.test(target)) throw new Error(`内部参照 ${file} → ${target}`)
        if (from) features.get(from)?.add(to)
      }
    }
  }
  checkCycles(edges)
  checkCycles(features)
  return features
}

if (isMain(import.meta.url)) {
  const features = checkArchitecture(process.cwd())
  for (const [name, deps] of features) console.log(name, '→', [...deps].sort().join(', ') || 'なし')
}
