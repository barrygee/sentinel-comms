import { inject, provide, type InjectionKey } from 'vue'

/** Where a form is: in the narrow map panel, or on the host's settings page. */
export type MeshFormLook = 'panel' | 'settings'

const FORM_LOOK: InjectionKey<MeshFormLook> = Symbol('meshFormLook')

/** Give every field and button inside this component the settings page's look. */
export function provideSettingsLook(): void {
  provide(FORM_LOOK, 'settings')
}

/** The look for a form's own controls: the map panel's, unless a component around it says otherwise. */
export function useMeshFormLook(): MeshFormLook {
  return inject(FORM_LOOK, 'panel')
}

/** The same, as the props of a `BaseTextField`. A settings field has its caption beside it. */
export function useMeshFieldLook(): { density: MeshFormLook; layout: 'stacked' | 'inline' } {
  const look = useMeshFormLook()
  return { density: look, layout: look === 'settings' ? 'inline' : 'stacked' }
}
