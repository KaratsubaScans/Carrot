import { ReactNode } from 'react';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment } from 'react';

type Props = { title: string; isOpen: boolean; setIsOpen: (open: boolean) => void; children: ReactNode; buttonMsg: string };
export default function Modal({ title, children, isOpen, setIsOpen, buttonMsg }: Props) {
  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog open={isOpen} onClose={() => setIsOpen(false)} className="relative z-40">
        <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <TransitionChild as={Fragment} enter="ease-out duration-300" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100" leave="ease-in duration-200" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
              <DialogPanel className="w-full max-w-md overflow-hidden rounded-2xl bg-panelBackgroundColour p-6 text-left align-middle shadow-xl transition-all">
                <DialogTitle as="h2" className="text-lg font-medium leading-6 text-primaryColour">{title}</DialogTitle>
                <div className="mt-2 text-primaryColour">{children}</div>
                <div className="mt-4">
                  <button type="button" className="inline-flex justify-center rounded-md border border-transparent bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2" onClick={() => setIsOpen(false)}>{buttonMsg}</button>
                </div>
              </DialogPanel>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
