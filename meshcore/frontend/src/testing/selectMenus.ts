import { flushPromises, type VueWrapper } from '@vue/test-utils'

/** The options of the dropdown that is open. It is drawn in the page's body, outside the component. */
export function openOptions(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('body > [role="listbox"] > [role="option"]')]
}

/** Choose from a settings page's dropdown, which is open and drawn inside `root`. */
export async function chooseSetting(root: VueWrapper, label: string): Promise<void> {
  const option = root
    .findAll('.settings-dropdown-menu--open [role="option"]')
    .find((found) => found.text() === label)
  if (!option) throw new Error(`no option labelled ${label}`)
  await option.trigger('mousedown')
  await flushPromises()
}

/** An option's label, without its detail. */
export function optionLabel(option: Element): string {
  return option.querySelector('.base-select-menu-option-label')!.firstChild!.textContent!.trim()
}

/** Click the option of the open dropdown with this label. */
export async function clickOption(label: string): Promise<void> {
  const option = openOptions().find((found) => optionLabel(found) === label)
  if (!option) throw new Error(`no option labelled ${label}`)
  option.click()
  await flushPromises()
}
