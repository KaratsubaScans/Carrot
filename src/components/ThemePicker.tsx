import { Fragment } from 'react';
import { Listbox, ListboxButton, ListboxOption, ListboxOptions, Transition } from '@headlessui/react';
import colourThemes from 'types/theme.types';

function Swatches({ name }: { name: string }) {
  const t = colourThemes[name];
  if (!t) return null;
  return (
    <span className="flex flex-none -space-x-1" aria-hidden="true">
      {[t.background, t.panelBackground, t.primaryText].map((c, i) => (
        <span key={i} className="h-3.5 w-3.5 rounded-full"
          style={{ background: c, border: '1px solid var(--hairline)', boxShadow: 'var(--shadow-sm)' }} />
      ))}
    </span>
  );
}

/** Theme picker: compact button + dropdown panel with colour swatches.
 *  Headless UI Listbox gives full keyboard support (arrows/typeahead/Esc). */
export default function ThemePicker({ value, onChange, id, compact = false, fullWidth = false, labelledBy }:
  { value: string; onChange: (name: string) => void; id?: string; compact?: boolean; fullWidth?: boolean; labelledBy?: string }) {
  return (
    <Listbox value={value} onChange={onChange}>
      <div className="relative">
        <ListboxButton id={id} aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : `Colour theme: ${value}`}
          className={`dropdown flex items-center gap-2 pr-8 text-left ${fullWidth ? 'w-full' : 'max-w-[11rem]'}`}
          style={compact ? { minHeight: 44, height: 44 } : undefined}>
          <Swatches name={value} />
          <span className="flex-1 truncate">{value}</span>
          <svg className="select-chevron" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M5 7.5 10 12.5 15 7.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </ListboxButton>
        <Transition as={Fragment} enter="transition ease-out duration-150" enterFrom="opacity-0 translate-y-1 scale-[0.98]"
          enterTo="opacity-100 translate-y-0 scale-100" leave="transition ease-in duration-100"
          leaveFrom="opacity-100" leaveTo="opacity-0 translate-y-1">
          <ListboxOptions anchor="bottom end"
            className="z-50 mt-2 max-h-80 w-56 overflow-y-auto rounded-card p-1.5 shadow-lg2 focus:outline-none"
            style={{ background: 'var(--panelBackgroundColour)', border: '1px solid var(--hairline)', color: 'var(--textOnPanel)' }}>
            {Object.keys(colourThemes).map((name) => (
              <ListboxOption key={name} value={name}
                className="theme-option flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm font-semibold">
                <Swatches name={name} />
                <span className="flex-1 truncate">{name}</span>
                {name === value && <span aria-hidden="true" className="accent-text">✓</span>}
              </ListboxOption>
            ))}
          </ListboxOptions>
        </Transition>
      </div>
    </Listbox>
  );
}
