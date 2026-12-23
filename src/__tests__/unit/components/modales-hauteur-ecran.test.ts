// Garde : toute fenêtre modale (voile `fixed inset-0`) reste utilisable quand son contenu dépasse l'écran.
// Deux formes admises :
// - le voile défile : `overflow-y-auto` + `items-start` (avec items-center, le haut serait inatteignable) ;
// - le panneau est borné à l'écran (`max-h-[…vh]`) et défile, lui-même ou par une zone interne (`flex-col`).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')

function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) { if (nom !== '__tests__') fichiers(p, sortie) } else if (p.endsWith('.tsx')) sortie.push(p)
  }
  return sortie
}

type Balise = ts.JsxOpeningElement | ts.JsxSelfClosingElement

function classes(b: Balise): string {
  for (const a of b.attributes.properties) {
    if (ts.isJsxAttribute(a) && a.name.getText() === 'className') return a.initializer?.getText() ?? ''
  }
  return ''
}

function balises(racine: ts.Node): Balise[] {
  const out: Balise[] = []
  const visite = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) out.push(n)
    ts.forEachChild(n, visite)
  }
  visite(racine)
  return out
}

/** Contenu du voile ; un enfant `{body}` est remplacé par la valeur de la variable du même fichier. */
function contenu(voile: ts.JsxElement, sf: ts.SourceFile): Balise[] {
  const out: Balise[] = []
  for (const enfant of voile.children) {
    if (ts.isJsxExpression(enfant) && enfant.expression && ts.isIdentifier(enfant.expression)) {
      const nom = enfant.expression.text
      const visite = (n: ts.Node) => {
        if (ts.isVariableDeclaration(n) && n.name.getText() === nom && n.initializer) out.push(...balises(n.initializer))
        ts.forEachChild(n, visite)
      }
      visite(sf)
    } else out.push(...balises(enfant))
  }
  return out
}

function analyser(source: string, nom = 'x.tsx') {
  const sf = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let total = 0
  const defauts: number[] = []
  const visite = (n: ts.Node) => {
    if (ts.isJsxElement(n)) {
      const voile = classes(n.openingElement)
      if (/\bfixed\b/.test(voile) && /\binset-0\b/.test(voile)) {
        total++
        const [panneau, ...reste] = contenu(n, sf)
        const p = panneau ? classes(panneau) : ''
        const defile = (c: string) => /\boverflow(-y)?-auto\b/.test(c)
        const voileDefile = defile(voile) && /\bitems-start\b/.test(voile)
        const panneauBorne = /\bmax-h-(\[[^\]]*vh[^\]]*\]|screen)/.test(p)
          && (defile(p) || (/\bflex-col\b/.test(p) && reste.some(b => defile(classes(b)))))
        if (!voileDefile && !panneauBorne) defauts.push(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1)
      }
    }
    ts.forEachChild(n, visite)
  }
  visite(sf)
  return { total, defauts }
}

describe('fenêtres modales : hauteur limitée à l’écran', () => {
  it('le détecteur distingue une boîte sans borne d’une boîte bornée ou d’un voile défilant', () => {
    const jsx = (voile: string, panneau: string, corps = '') => `const x = <div className="fixed inset-0 ${voile}"><div className="${panneau}">${corps}</div></div>`
    expect(analyser(jsx('items-center', 'p-5')).defauts).toHaveLength(1)
    expect(analyser(jsx('items-center', 'max-h-[85vh]')).defauts).toHaveLength(1)
    expect(analyser(jsx('items-center overflow-y-auto', 'p-5')).defauts).toHaveLength(1)
    expect(analyser(jsx('items-center', 'max-h-[85vh] overflow-y-auto')).defauts).toHaveLength(0)
    expect(analyser(jsx('items-center', 'max-h-[85vh] flex flex-col', '<div className="overflow-y-auto" />')).defauts).toHaveLength(0)
    expect(analyser(jsx('items-start overflow-y-auto', 'p-5')).defauts).toHaveLength(0)
  })

  it('aucune fenêtre modale de l’application ne peut dépasser l’écran sans défilement', () => {
    let total = 0
    const defauts: string[] = []
    for (const f of fichiers(SRC)) {
      const r = analyser(readFileSync(f, 'utf8'), f)
      total += r.total
      defauts.push(...r.defauts.map(l => `${relative(SRC, f)}:${l}`))
    }
    expect(total).toBeGreaterThanOrEqual(10) // le balayage voit bien les boîtes existantes
    expect(defauts).toEqual([])
  })
})
