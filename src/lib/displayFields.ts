import { formFieldsOf } from '../domain/engine'
import { translatedFields } from '../domain/captions'
import { english } from './i18n'

export function displayFields(graph: Parameters<typeof formFieldsOf>[0]) {
  return translatedFields(formFieldsOf(graph), english)
}
