// Actions proches (docs/specs/plan-action-unique.md, R1) : rapprochement par intitulé, pur.
import { describe, expect, it } from 'vitest'
import { actionsProches, similariteTitres, SEUIL_ACTIONS_PROCHES } from '@/lib/plan-action-similarite'

const proche = (a: string, b: string) => similariteTitres(a, b) >= SEUIL_ACTIONS_PROCHES

describe('similariteTitres', () => {
  it('critère 1 : « Déployer le MFA » ≈ « Déploiement du MFA »', () => {
    expect(similariteTitres('Déployer le MFA', 'Déploiement du MFA')).toBe(1)
  })
  it('accents et casse ignorés', () => {
    expect(similariteTitres('DEPLOYER LE MFA', 'déployer le mfa')).toBe(1)
  })
  it('verbe et nom, singulier et pluriel, dans plusieurs langues', () => {
    expect(proche('Chiffrer les sauvegardes', 'Chiffrement de la sauvegarde')).toBe(true)
    expect(proche('Segmenter le réseau', 'Segmentation du réseau')).toBe(true)
    expect(proche('Deploy MFA', 'Deployment of MFA')).toBe(true)
    expect(proche('Implement backup encryption', 'Implementation of backup encryption')).toBe(true)
  })
  it('un intitulé plus précis reste proche', () => {
    expect(proche('Déployer le MFA', 'Déployer le MFA pour les comptes administrateurs et les prestataires')).toBe(true)
  })
  it('même verbe, autre objet : pas proche', () => {
    expect(proche('Déployer le MFA', 'Déployer un SIEM')).toBe(false)
    expect(proche('Former les administrateurs', 'Former les développeurs')).toBe(false)
    expect(proche('Plan de reprise lot 1', 'Achat de licences')).toBe(false)
  })
  it.each([
    ['Mettre en place une authentification multifacteur', 'Déployer l’authentification multifacteur'],
    ['Activer la double authentification sur la messagerie', 'Déployer le MFA'],
    ['Authentification multi-facteurs pour tous', 'Déployer l’authentification multifacteur'],
    ['Set up two-factor authentication', 'Roll out MFA'],
    ['Zwei-Faktor-Authentifizierung einführen', 'MFA einführen'],
    ['Implantar el doble factor', 'Desplegar la autenticación multifactor'],
    ['Introdurre l’autenticazione a due fattori', 'Attivare l’autenticazione a più fattori'],
    ['Mettre en œuvre le chiffrement des sauvegardes', 'Chiffrer les sauvegardes'],
    ['Imposer l’authentification forte', 'Déployer le MFA'],
  ])('même travail dit autrement : « %s » ≈ « %s »', (x, y) => { expect(proche(x, y)).toBe(true) })
  it.each([
    ['Mettre en place une cellule de crise', 'Mettre en place un SIEM'],
    ['Mettre à jour la PSSI', 'Mettre à jour les serveurs'],
    ['Tester les sauvegardes', 'Chiffrer les sauvegardes'],
    ['Déployer le MFA', 'Authentification des documents'],
    ['Déployer le MFA', 'Désactiver le MFA pour les comptes de service'],
    ['Installer le VPN', 'Supprimer le VPN'],
    ['Déployer le MFA', 'Analyser les deux facteurs de risque'],
  ])('verbe commun, travail différent : « %s » ≠ « %s »', (x, y) => { expect(proche(x, y)).toBe(false) })
  it('intitulé vide ou réduit à des mots vides : 0', () => {
    expect(similariteTitres('', 'Déployer le MFA')).toBe(0)
    expect(similariteTitres('le la de', 'de la')).toBe(0)
  })
})

describe('actionsProches', () => {
  const c = (id: string, titre: string) => ({ id, titre })
  it('trie par score, 5 au plus, sans les actions éloignées', () => {
    const liste = [c('loin', 'Acheter des écrans'), c('large', 'Déployer le MFA pour les prestataires externes'), ...Array.from({ length: 6 }, (_, i) => c(`x${i}`, 'Déploiement du MFA'))]
    const r = actionsProches('Déployer le MFA', liste)
    expect(r).toHaveLength(5)
    expect(r.every(a => a.score === 1)).toBe(true)
    expect(actionsProches('Déployer le MFA', liste.slice(0, 2)).map(a => a.id)).toEqual(['large'])
  })
})
