import { useLayoutEffect, useRef, type FocusEvent, type FormEvent, type KeyboardEvent } from 'react';

type Save = (form: HTMLFormElement, field: string) => void;

export function useLiveProperties(save: Save, locked = false) {
  const ref = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    for (const input of ref.current?.querySelectorAll<HTMLInputElement>('input[type="number"]') ?? []) {
      const saved = input.dataset.savedValue ?? input.defaultValue;
      if (input !== document.activeElement && input.value !== saved) input.value = saved;
    }
  });

  return {
    ref,
    onChange(event: FormEvent<HTMLFormElement>) {
      const field = event.target;
      if (locked || !(field instanceof HTMLInputElement || field instanceof HTMLSelectElement) || !field.name) return;
      if (field.validity.valid) {
        save(event.currentTarget, field.name);
      }
    },
    onBlur(event: FocusEvent<HTMLFormElement>) {
      const field = event.target;
      if (field instanceof HTMLInputElement && field.type === 'number') {
        field.value = field.dataset.savedValue ?? field.defaultValue;
      }
    },
    onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'number') {
        event.preventDefault();
        event.target.blur();
      }
    },
    onSubmit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); },
  };
}
