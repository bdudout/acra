// ─── Contrôles de formulaire sans nom accessible (E-K8, FIN-KO-4) ─────────────────────────────────────
// Critère de la recette : input / select / textarea sans <label> associé, ni aria-label, ni aria-labelledby, ni title.
// Le placeholder ne compte pas (il disparaît à la saisie). Les champs cachés (type=hidden) sont ignorés.
export function controlesSansNom(racine: ParentNode): string[] {
  return [...racine.querySelectorAll('input, select, textarea')]
    .filter(el => (el as HTMLInputElement).type !== 'hidden')
    .filter(el => {
      const c = el as HTMLInputElement
      const labels = c.labels ? [...c.labels].filter(l => (l.textContent ?? '').trim()) : []
      return labels.length === 0
        && !(el.getAttribute('aria-label') ?? '').trim()
        && !(el.getAttribute('aria-labelledby') ?? '').trim()
        && !(el.getAttribute('title') ?? '').trim()
    })
    .map(el => `${el.tagName.toLowerCase()}[${(el as HTMLInputElement).type ?? ''}]${el.getAttribute('placeholder') ? ` « ${el.getAttribute('placeholder')} »` : ''}${(el as HTMLInputElement).value ? ` = ${String((el as HTMLInputElement).value).slice(0, 30)}` : ''}`)
}
