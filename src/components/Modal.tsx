import { ReactNode } from 'react';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment } from 'react';

type Props = { title: string; isOpen: boolean; setIsOpen: (open: boolean) => void; children: ReactNode; buttonMsg: string };
export default function Modal({ title, children, isOpen, setIsOpen, buttonMsg }: Props) {
  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog open={isOpen} onClose={() => setIsOpen(false)} className="relative z-40">
        <TransitionChild as={Fragment} enter="ease-out duration-300" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-200" leaveFrom="opacity-100" leaveTo="opacity-0">
            <div className="fixed inset-0 bg-black/45" style={{ backdropFilter: 'blur(4px)' }} aria-hidden="true" />
          </TransitionChild>
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <TransitionChild as={Fragment} enter="duration-300" enterFrom="opacity-0 scale-95 translate-y-4" enterTo="opacity-100 scale-100" leave="ease-in duration-200" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
              <DialogPanel className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-cardlg bg-panelBackgroundColour panel-surface p-5 sm:p-6 text-left align-middle shadow-lg2" style={{ transitionTimingFunction: 'var(--ease-spring)' }}>
                <DialogTitle as="h2" className="text-lg font-medium leading-6 text-textOnPanel">{title}</DialogTitle>
                <div className="mt-2 text-textOnPanel">{children}</div>
                <div className="mt-4">
                  <button type="button" className="btn btn-accent w-full sm:w-auto" onClick={() => setIsOpen(false)}>{buttonMsg}</button>
                </div>
              </DialogPanel>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
