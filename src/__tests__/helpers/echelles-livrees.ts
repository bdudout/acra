// Remplace `@/lib/configuration-server` dans un test unitaire : toutes les organisations sur l'échelle livrée, sans base.
// Usage : vi.mock('@/lib/configuration-server', () => import('../../helpers/echelles-livrees'))
import { classeurParOrganisation, resolveScaleConfig } from '@/lib/risk-scale'

export const getEffectiveScaleConfig = async () => resolveScaleConfig(null)
export const getEffectiveScaleConfigs = async () => () => resolveScaleConfig(null)
export const getClasseurs = async () => classeurParOrganisation(() => null)
