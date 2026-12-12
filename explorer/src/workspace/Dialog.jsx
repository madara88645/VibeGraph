import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// Native dialogs make the rest of the workspace inert. The fallback also
// supports older WebViews that implement <dialog> without showModal().
export default function Dialog({ className = '', titleId, onDismiss, children, locked = false }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    const opener = document.activeElement;
    if (node.showModal) node.showModal();
    else node.setAttribute('open', '');
    return () => {
      node.close?.();
      if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const close = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      if (!locked) onDismiss();
    };
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [locked, onDismiss]);
  return createPortal(
    <dialog
      ref={dialog}
      className={`vg-dialog ${className}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) onDismiss();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !locked) onDismiss();
      }}
    >
      <div className="dialog-body">{children}</div>
    </dialog>,
    document.body,
  );
}
