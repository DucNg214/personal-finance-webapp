import {useEffect,useRef,type ReactNode} from 'react';

export default function ModalFrame({children,onDismiss,label}:{children:ReactNode;onDismiss:()=>void;label:string}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    const opener=document.activeElement;
    dialog.showModal();
    return ()=>{dialog.close();if(opener instanceof HTMLElement) opener.focus()};
  },[]);
  return <dialog ref={ref} aria-label={label} onCancel={e=>{e.preventDefault();onDismiss()}} className="m-auto max-h-[90dvh] w-[min(94vw,32rem)] overflow-y-auto rounded-2xl bg-transparent p-0 backdrop:bg-slate-900/50">{children}</dialog>;
}
