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

/**
 * The same, as the props of a `BaseTextField`: written on a line in both places. A settings field has
 * its caption beside it. In the panel, `MeshChat` gives the type sizes the settings page would.
 */
export function useMeshFieldLook(): { density: 'settings'; layout: 'stacked' | 'inline' } {
  return { density: 'settings', layout: useMeshFormLook() === 'settings' ? 'inline' : 'stacked' }
}
